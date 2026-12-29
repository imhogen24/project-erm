import { statSync } from "node:fs"
import path from "node:path"

import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import type { EmailTemplateKey } from "@/db/project-email-lists"
import {
  files,
  projectEmailFiles,
  projectEmails,
  projectInvitations,
} from "@/db/schema"
import { composedOf, type EmailValues } from "@/lib/project-emails/rules"
import { emailTemplates } from "@/lib/project-emails/templates"
import { DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { factsOf } from "@/server/project-emails/access"
import { saveEmailFiles } from "@/server/project-emails/files"
import { createEmail, saveEmail } from "@/server/project-emails/write-email"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { inviteObserver } from "@/server/projects/invite"
import { openProject } from "@/server/projects/with-project"

import { atKnust, firstPhase, mensahBonsu, type SeedPerson } from "../seed-data"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A team on Capstone Pro with two official emails: a request for a quotation that was
// sent with one PDF, and a request for a visit whose date is still missing and that has
// Master Design Spec picked.

const efuaLamptey: SeedPerson = {
  name: "Efua Lamptey",
  email: "emails.lead@university.example",
  details: atKnust("student", "+233 27 466 4660"),
}

const kwabenaAdusei: SeedPerson = {
  name: "Kwabena Adusei",
  email: "emails.second@university.example",
  details: atKnust("student", "+233 27 466 4661"),
}

const selormAgbo: SeedPerson = {
  name: "Selorm Agbo",
  email: "emails.observer@university.example",
  details: atKnust("lecturer", "+233 50 466 4662"),
}

const requestId = "IGA-2026-466"

const workspace = "Palm Kernel Sheller Team 2026"

const SEED_PDF = "cassava-grater-defence.pdf"

const SEED_PDF_KEY = "cassava-grater-defence--466.pdf"

const SEED_PDF_NAME =
  "P1.6 Master Design Spec - Palm Kernel Sheller with Hopper.pdf"

// The text of a template with these markers replaced, as a student would type it.
function written(
  template: EmailTemplateKey,
  words: Record<string, string>
): Pick<EmailValues, "subject" | "message"> {
  const { subject, message } = emailTemplates[template]

  const replaced = (text: string) =>
    Object.entries(words).reduce(
      (now, [marker, word]) => now.replaceAll(`[${marker}]`, word),
      text
    )

  return { subject: replaced(subject), message: replaced(message) }
}

type SeedEmail = {
  dialogId: string
  template: EmailTemplateKey
  values: EmailValues
  isSent: boolean
}

const emails: SeedEmail[] = [
  {
    dialogId: "46600000-0000-4000-8000-000000000001",
    template: "quotation",
    values: {
      recipientName: "Mr. Kwame Boakye",
      organisation: "Boakye Metal Works",
      recipientEmail: "sales@boakye-metal.example",
      copiesTo: "lab@university.example",
      ...written("quotation", {
        Item: "drum shaft",
        Quantity: "2",
        Date: "22 Jan 2027",
      }),
    },
    isSent: true,
  },
  {
    dialogId: "46600000-0000-4000-8000-000000000002",
    template: "visit",
    values: {
      recipientName: "Ms. Akosua Asante",
      organisation: "Asante Palm Oil Mill",
      recipientEmail: "visits@asante-palm.example",
      copiesTo: "",
      ...written("visit", {
        Place: "Asante Palm Oil Mill",
        "What you want to see": "how the palm nuts are cracked and separated",
        Length: "two hours",
        Number: "two",
      }),
    },
    isSent: false,
  },
]

type At = { database: Database; projectId: string; idOf: IdOf }

// Seeding never sends a real email.
const as = async ({ database, idOf }: At, { email }: SeedPerson) => ({
  database,
  actor: await idOf(email),
  transport: createFakeTransport(),
})

// Invited and accepted through the app's own functions, once.
async function joinObserver(at: At) {
  const { database, projectId } = at
  const now = workingDaysBefore(2, new Date())

  const invitationNow = async () =>
    (
      await database
        .select()
        .from(projectInvitations)
        .where(
          and(
            eq(projectInvitations.projectId, projectId),
            eq(projectInvitations.email, selormAgbo.email)
          )
        )
    )[0]

  if (!(await invitationNow())) {
    await inviteObserver({
      ctx: await as(at, efuaLamptey),
      input: {
        projectId,
        name: selormAgbo.name,
        email: selormAgbo.email,
        kind: "observer",
      },
      now,
    })
  }

  const invitation = await invitationNow()

  if (invitation?.status === "pending") {
    await acceptInvitation({
      ctx: await as(at, selormAgbo),
      input: { invitationId: invitation.id },
      now,
    })
  }
}

// Once: a project that has an email already keeps what it has.
async function writeEmails(at: At) {
  const { database, projectId } = at

  const [any] = await database
    .select({ id: projectEmails.id })
    .from(projectEmails)
    .where(eq(projectEmails.projectId, projectId))
    .limit(1)

  if (any) {
    return
  }

  const now = workingDaysBefore(1, new Date())
  const ctx = await as(at, efuaLamptey)
  const opened = await openProject({ ctx, input: { projectId } })
  const facts = await factsOf(database, opened)

  const seedSize = statSync(
    path.join(process.cwd(), "public", "seed-files", SEED_PDF)
  ).size

  for (const { dialogId, template, values, isSent } of emails) {
    const { id: emailId } = await createEmail({
      ctx,
      input: { projectId, dialogId, template },
      now,
    })

    const { savedAt: expectedSavedAt } = await saveEmail({
      ctx,
      input: { projectId, emailId, values, expectedSavedAt: now },
      now,
    })

    if (isSent) {
      // Stored in seed storage so View and Download read from public/seed-files/ without
      // UploadThing, including on a deployed preview.
      await database.transaction(async (transaction) => {
        const [stored] = await transaction
          .insert(files)
          .values({
            storage: "seed",
            key: SEED_PDF_KEY,
            name: SEED_PDF_NAME,
            size: seedSize,
            contentType: "application/pdf",
            uploadedBy: ctx.actor,
            projectId,
          })
          .returning({ id: files.id })

        await transaction.insert(projectEmailFiles).values({
          emailId,
          place: 1,
          kind: "screen",
          targetId: MASTER_SPEC,
          pickName: "P1.6 Master Design Spec",
          fileName: SEED_PDF_NAME,
          fileId: stored!.id,
        })

        const out = composedOf(values, facts)

        await transaction
          .update(projectEmails)
          .set({
            state: "sent",
            recipientName: out.recipientName,
            organisation: out.organisation,
            recipientEmail: out.recipientEmail,
            sentSubject: out.subject,
            sentMessage: out.message,
            senderLine: out.senderLine,
            replyLine: out.replyLine,
            sentCopies: out.copies,
            replyTo: out.replyTo,
            senderId: ctx.actor,
            senderName: facts.senderName,
            firstTriedAt: now,
            lastTriedAt: now,
            sentAt: now,
          })
          .where(eq(projectEmails.id, emailId))
      })
    } else {
      await saveEmailFiles({
        ctx,
        input: {
          projectId,
          emailId,
          picks: [{ kind: "screen", targetId: MASTER_SPEC }],
          expectedSavedAt,
        },
        now,
      })
    }
  }
}

export const emailsSample: Sample = {
  people: [efuaLamptey, kwabenaAdusei, selormAgbo],
  workspaces: [
    {
      name: workspace,
      plan: "capstone_pro",
      owner: efuaLamptey,
      members: [kwabenaAdusei],
    },
  ],
  project: {
    requestId,
    name: "Palm Kernel Sheller with Hopper",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: efuaLamptey, role: "PL" },
      { person: kwabenaAdusei, role: "DE" },
    ],
    leaderAlso: ["AN"],
    details: {
      problemStatement:
        "Processors crack palm kernels one handful at a time between stones, which is slow and breaks many kernels. Design a sheller with a hopper that feeds them evenly and keeps the kernels whole.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 3,
    askedDaysAgo: 4,
  },
  screens: [
    {
      requestId,
      records: firstPhase(efuaLamptey, kwabenaAdusei).filter(
        ({ toolId }) => toolId === DESIGN_BRIEF || toolId === MASTER_SPEC
      ),
    },
  ],
  async more(database, idOf) {
    const project = await sampleProject(database, requestId)

    if (project?.status !== "active") {
      return
    }

    const at = { database, projectId: project.id, idOf }

    await joinObserver(at)
    await writeEmails(at)
  },
  previews: [
    {
      screen: "Emails, as the leader (RDP-466, RDP-467)",
      loginAs: efuaLamptey.email,
      path: "/projects",
      expect:
        'Open Palm Kernel Sheller with Hopper, then Emails, after Meetings in the menu. Drafts has "Request to visit Asante Palm Oil Mill" with 1 under PDFs, and Sent has "Request for a quotation: drum shaft" with 1 under PDFs. On the sent email, the box PDFs has View and Download, both opening the stored PDF, and Copy to a new draft opens a new draft with the same recipient, subject, message and PDF pick. On the draft of the visit, the box PDFs stands between Email and Preview with P1.6 Master Design Spec (Open and Remove), and Preview lists it. Attach PDFs opens a dialog with search and offers Design Brief and Master Design Spec (no unstarted screen). With [Date] replaced, Send says "1 PDF", sends it and stores the PDF so later edits to Master Design Spec never change the sent email. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Emails, as another student (RDP-466, RDP-467)",
      loginAs: kwabenaAdusei.email,
      path: "/projects",
      expect:
        "In Emails of the same project, New email, typing in a draft, attaching and removing PDFs, copying a sent email to a new draft and Delete draft (which asks first) all work. No draft has Send.",
    },
    {
      screen: "Emails, as the supervisor (RDP-466, RDP-467)",
      loginAs: mensahBonsu.email,
      path: "/projects",
      expect:
        'Emails of Palm Kernel Sheller with Hopper has both boxes and no New email. On the draft, the box PDFs shows P1.6 Master Design Spec with Open and no Attach PDFs or Remove. On the sent email, View and Download open the PDF, with no Copy to a new draft. Once the leader sends the draft, the bell has "Email sent: Request to visit Asante Palm Oil Mill", which opens it.',
    },
    {
      screen: "Emails, as an observer (RDP-466, RDP-467)",
      loginAs: selormAgbo.email,
      path: "/projects",
      expect:
        'Emails of Palm Kernel Sheller with Hopper has only the box Sent. The sent email names Mr. Kwame Boakye, Boakye Metal Works, has View and Download for its PDF (both open it), no Copy to a new draft, and no email address anywhere. The address of a draft or of a file of an email that was not sent says "Page not found". On a project on Academy Free, such as those of student.lead@university.example, the menu has no Emails.',
    },
  ],
}
