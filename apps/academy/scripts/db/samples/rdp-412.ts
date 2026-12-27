import { addComment, listComments } from "@imhogen/engine/comments/comments"
import { createFakeTransport } from "@imhogen/engine/email"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetingMinutes, phaseSubmissions } from "@/db/schema"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import type { SigningRole } from "@/lib/phase-signers"
import { MASTER_SPEC } from "@/lib/tool-id"
import { createMinutes } from "@/server/minutes/create-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { sendBackPhase } from "@/server/phases/decide-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  type SeedPerson,
} from "../seed-data"
import { daysAfter, workingDayBefore } from "../seed-minutes"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// A team whose first phase was sent back, for the inbox: the phase, a mention and a
// task wait for its only student. Its screens have the answers of IGA-2026-006.

const adjoaNkansah: SeedPerson = {
  name: "Adjoa Nkansah",
  email: "returned.lead@university.example",
  details: atKnust("student", "+233 27 412 4120"),
}

const requestId = "IGA-2026-412"

const workspace = "Foot Pedal Peeler Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

const WORKBOOK = "02A"

const HUDDLE = "Weekly Design Huddle — Foot Pedal"

const question = "@Adjoa Nkansah which test measures this?"

type At = { database: Database; projectId: string; idOf: IdOf }

// Only the seed's own submission, while nobody decided it.
async function sendBack({ database, projectId, idOf }: At) {
  const actor = await idOf(mensahBonsu.email)

  const [submission, ...others] = await database
    .select()
    .from(phaseSubmissions)
    .where(eq(phaseSubmissions.projectId, projectId))

  if (
    !submission ||
    others.length > 0 ||
    submission.decision ||
    !(await isConfirmedSupervisor(database, { projectId, personId: actor }))
  ) {
    return
  }

  await sendBackPhase({
    // Seeding never sends a real email.
    ctx: { database, actor, transport: createFakeTransport() },
    input: {
      projectId,
      workbook: WORKBOOK,
      submissionId: submission.id,
      reason: "Give DS-014 the unit of the test, and say who measures it.",
    },
    now: workingDaysBefore(1, new Date()),
  })
}

async function askOnRow({ database, projectId, idOf }: At) {
  const ctx = { database, actor: await idOf(mensahBonsu.email) }
  const recordId = await currentRecordId(database, projectId, MASTER_SPEC)

  // Null for someone who is no longer on the project.
  const threads = recordId && (await listComments({ ctx, input: { recordId } }))

  if (!recordId || !threads || threads.some(({ body }) => body === question)) {
    return
  }

  await addComment({
    ctx,
    input: {
      recordId,
      body: question,
      row: { field: "specifications", key: "DS-014" },
    },
  })
}

// The huddle of the working day before, finished. One a seed made and stopped goes on
// where it was.
async function holdHuddle({ database, projectId, idOf }: At) {
  const writer = await idOf(adjoaNkansah.email)
  const supervisor = await idOf(mensahBonsu.email)
  const ctx = { database, actor: writer }
  const today = dayIn(new Date(), DEFAULT_ZONE)

  const huddleNow = async () => {
    const [minutes] = await database
      .select()
      .from(meetingMinutes)
      .where(
        and(
          eq(meetingMinutes.projectId, projectId),
          eq(meetingMinutes.title, HUDDLE)
        )
      )

    return minutes
  }

  const meeting = {
    title: HUDDLE,
    date: workingDayBefore(today),
    start: "16:00",
    end: "16:30",
    zone: DEFAULT_ZONE,
  }

  if (!(await huddleNow())) {
    await createMinutes({
      ctx,
      input: {
        projectId,
        workbook: WORKBOOK,
        form: "MIN_TEAM_SYNC",
        ...meeting,
      },
    })
  }

  const draft = (await huddleNow())!

  if (draft.state !== "draft") {
    return
  }

  const input = { projectId, minutesId: draft.id }

  await saveMinutes({
    ctx,
    input: {
      ...input,
      expectedSavedAt: draft.savedAt,
      values: {
        ...meeting,
        facilitator: writer,
        noteTaker: writer,
        recordingAgreed: false,
        attendance: [
          { name: writer, attendance: "Present" },
          {
            name: supervisor,
            attendance: "Excused",
            notes: "Optional for weekly sync",
          },
        ],
        workstreams: [
          {
            member: writer,
            completed: "Drew the pedal linkage and sized the return spring.",
            blocker: "None",
            reference: "AC-PD.P1",
            syncStatus: "On Track",
          },
        ],
        tasks: [
          {
            action: "Time ten strokes of the pedal with a full drum",
            assignee: writer,
            dueDate: daysAfter(today, 5),
            priority: "Medium",
            status: "In progress",
          },
          {
            action: "Send the photos of the test stand to the supervisor",
            assignee: writer,
            dueDate: daysAfter(today, 1),
            priority: "Low",
            status: "Resolved",
          },
        ],
      },
    },
  })

  await finalizeMinutes({
    ctx,
    input: { ...input, expectedSavedAt: (await huddleNow())!.savedAt },
  })
}

export const returnedPeeler: Sample = {
  people: [adjoaNkansah],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: adjoaNkansah,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler with Foot Pedal",
    serviceTrack: "AC-PD",
    workspace,
    team: [{ person: adjoaNkansah, role: "PL" }],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Processors in villages without power peel cassava by knife, which wastes 18–25% of each tuber and cuts their hands. Design a peeler that one person drives with a foot pedal.",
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
    calendarDaysAgo: 5,
    askedDaysAgo: 6,
  },
  screens: [{ requestId, records: firstPhase(adjoaNkansah, adjoaNkansah) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu),
      releasedBy: adjoaNkansah,
      submitted: {
        signatures: signers.map((role) => ({ by: adjoaNkansah, role })),
        by: adjoaNkansah,
        daysAgo: 3,
      },
    },
  ],
  async more(database, idOf) {
    const project = await sampleProject(database, requestId)

    if (project?.status !== "active") {
      return
    }

    const at = { database, projectId: project.id, idOf }

    await sendBack(at)
    await askOnRow(at)
    await holdHuddle(at)
  },
  previews: [
    {
      screen: "Inbox (RDP-412)",
      loginAs: adjoaNkansah.email,
      path: "/inbox",
      expect:
        'The foot of the menu has Inbox with 3 after it, just above Standards and methods: here, inside the project and in the phone\'s Menu. "3 waiting", Show without To review, and the table Waiting for you: P1 was sent back with "Give DS-014 the unit of the test, and say who measures it.", 18 Jan 2027 as its date; "Dr. K. Mensah-Bonsu mentioned you on P1.6 Master Design Spec, DS-014" with Done; and "Time ten strokes of the pedal with a full drum", ACT-01, due 5 days after seeding, with its status, In progress. The mention opens the comment on its row, and back here it still waits. Done takes it away, the number is 2 and the line in the bell is read. Resolved takes the task away, and the minutes show it so. Tasks alone is /inbox?show=tasks, also after a reload. Submitting P1 again takes the last row away: "Nothing waits for you". Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Inbox, as the supervisor (RDP-412)",
      loginAs: mensahBonsu.email,
      path: "/inbox?show=review",
      expect:
        'Show has To review. To review and Changes hold the same phases, change requests, answers and theses as Phases to review, and each opens the same page. A date that has passed is in red and first. Once Adjoa submits P1 again, "P1 is ready for review" is here for Cassava Peeler with Foot Pedal.',
    },
    {
      screen: "Inbox, a mark to check (RDP-412)",
      loginAs: "test.lead@university.example",
      path: "/inbox?show=changes",
      expect:
        '"Check P2: P1 changed" for IGA-2026-008. It opens the mark on the page of P2. Once it is answered there the row is gone, and the supervisor has "Look at the check of P2". Reset the database afterwards.',
    },
    {
      screen: "Inbox, minutes to approve (RDP-412)",
      loginAs: "visiting.lecturer@university.example",
      path: "/inbox",
      expect:
        '"Approve minutes: AG-1 Review of the Slicer Specification" for IGA-2026-009. It opens the minutes over the project.',
    },
    {
      screen: "Inbox, for a mentor and for staff (RDP-412)",
      loginAs: "mentor@millworks.example",
      path: "/inbox",
      expect:
        'Only mentions, if there are any, or "Nothing waits for you". As ops@imhogen.example the menu has no Inbox, and the address says "Nothing waits for you".',
    },
  ],
}
