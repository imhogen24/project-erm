import { createFakeTransport } from "@imhogen/engine/email"
import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetingMinutes, meetings, projectEmails } from "@/db/schema"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import { composedOf } from "@/lib/project-emails/rules"
import { planMeeting } from "@/server/meetings/save-meeting"
import { correctMinutes } from "@/server/minutes/correct-minutes"
import { createMinutes } from "@/server/minutes/create-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { minutesPeople } from "@/server/minutes/minutes-people"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { factsOf } from "@/server/project-emails/access"
import { createEmail, saveEmail } from "@/server/project-emails/write-email"
import { openProject } from "@/server/projects/with-project"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team on Capstone Pro where things did not go to plan: a meeting nobody confirmed before
// its day, an email that was not sent, and final minutes with a correction and a task that is
// late. Its project has a very long name. The days count from the day of seeding.

const mawuli: SeedPerson = {
  name: "Mawuli Kwadzo Agbenyega-Dzokoto",
  email: "around.lead@university.example",
  details: atKnust("student", "+233 27 488 4880"),
}

const esther: SeedPerson = {
  name: "Esther Nyarko",
  email: "around.second@university.example",
  details: atKnust("student", "+233 27 488 4881"),
}

const requestId = "IGA-2026-488"

const workspace =
  "Mechanical Engineering Capstone, Group 14, Shea Butter Processing 2026"

const DAY_MS = 24 * 60 * 60 * 1000

const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS)

const dayFromNow = (days: number) => dayIn(daysFromNow(days), DEFAULT_ZONE)

type At = { database: Database; projectId: string; idOf: IdOf }

// Planned a week ago for the day before yesterday, and never confirmed.
async function forgetMeeting({ database, projectId, idOf }: At) {
  const [any] = await database
    .select({ id: meetings.id })
    .from(meetings)
    .where(eq(meetings.projectId, projectId))
    .limit(1)

  if (any) {
    return
  }

  const { team } = await minutesPeople(database, projectId)

  await planMeeting({
    ctx: { database, actor: await idOf(mawuli.email) },
    input: {
      projectId,
      dialogId: "48800000-0000-4000-8000-000000000001",
      values: {
        title: "Kneading trials with the women's cooperative at Tamale",
        form: "MIN_DISCOVERY",
        belongsTo: "02A",
        date: dayFromNow(-2),
        start: "14:00",
        end: "15:30",
        timeZone: DEFAULT_ZONE,
        where: "in_person",
        link: "",
        place: "Shea butter workshop, Tamale",
        agenda: "Watch one batch being kneaded by hand, and time it.",
        people: team.map(({ id }) => id),
      },
    },
    now: daysFromNow(-7),
  })
}

// The provider refused it. Seeding never sends a real email.
async function refuseEmail({ database, projectId, idOf }: At) {
  const [any] = await database
    .select({ id: projectEmails.id })
    .from(projectEmails)
    .where(eq(projectEmails.projectId, projectId))
    .limit(1)

  if (any) {
    return
  }

  const now = new Date()

  const ctx = {
    database,
    actor: await idOf(mawuli.email),
    transport: createFakeTransport(),
  }

  const values = {
    recipientName: "Ms. Fuseina Alhassan",
    organisation: "Tamale Shea Cooperative",
    recipientEmail: "office@tamale-shea.example",
    copiesTo: "",
    subject: "Thank you for the visit",
    message:
      "Dear Ms. Fuseina Alhassan,\n\nThank you for showing us how a batch of shea butter is kneaded. We will send you our drawings when they are ready.",
  }

  const { id: emailId } = await createEmail({
    ctx,
    input: {
      projectId,
      dialogId: "48800000-0000-4000-8000-000000000002",
      template: "blank",
    },
    now,
  })

  await saveEmail({
    ctx,
    input: { projectId, emailId, values, picks: [], expectedSavedAt: now },
    now,
  })

  const facts = await factsOf(
    database,
    await openProject({ ctx, input: { projectId } })
  )

  const out = composedOf(values, facts)

  await database
    .update(projectEmails)
    .set({
      state: "not_sent",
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
    })
    .where(eq(projectEmails.id, emailId))
}

// Final, with one task that is late and one that is not, both the leader's, and a correction.
async function writeMinutes({ database, projectId, idOf }: At) {
  const [any] = await database
    .select({ id: meetingMinutes.id })
    .from(meetingMinutes)
    .where(eq(meetingMinutes.projectId, projectId))
    .limit(1)

  if (any) {
    return
  }

  const writer = await idOf(mawuli.email)
  const ctx = { database, actor: writer }
  const { team } = await minutesPeople(database, projectId)

  const meeting = {
    title: "Kneading drum, first ideas",
    date: dayFromNow(-10),
    start: "10:00",
    end: "10:45",
    zone: DEFAULT_ZONE,
  }

  const { id: minutesId } = await createMinutes({
    ctx,
    input: {
      projectId,
      workbook: "02A",
      form: "MIN_BLANK_PAD",
      ...meeting,
    },
  })

  const input = { projectId, minutesId }

  const [made] = await database
    .select({ savedAt: meetingMinutes.savedAt })
    .from(meetingMinutes)
    .where(eq(meetingMinutes.id, minutesId))

  const task = { assignee: writer, priority: "High", status: "Open" }

  const { savedAt } = await saveMinutes({
    ctx,
    input: {
      ...input,
      expectedSavedAt: made!.savedAt,
      values: {
        ...meeting,
        facilitator: writer,
        noteTaker: writer,
        recordingAgreed: false,
        attendance: team.map(({ id }) => ({ name: id, attendance: "Present" })),
        notes: [
          {
            topic: "Shape of the drum",
            minutes: 30,
            notes: "A round drum leaves butter in the corners of the lid.",
            followUp: "Draw a drum with a cone at each end.",
          },
        ],
        tasks: [
          {
            ...task,
            action: "Measure how long one batch is kneaded by hand",
            dueDate: dayFromNow(-3),
          },
          {
            ...task,
            action: "Ask the workshop for the price of a 2 mm steel sheet",
            dueDate: dayFromNow(30),
          },
        ],
      },
    },
  })

  await finalizeMinutes({ ctx, input: { ...input, expectedSavedAt: savedAt } })
  await correctMinutes({
    ctx,
    input: { ...input, text: "The sheet is 3 mm thick, not 2 mm." },
  })
}

export const aroundTheWork: Sample = {
  people: [mawuli, esther],
  workspaces: [
    {
      name: workspace,
      plan: "capstone_pro",
      owner: mawuli,
      members: [esther],
    },
  ],
  project: {
    requestId,
    name: "Shea Butter Kneading Machine with a Double-Cone Drum, Foot Pedal and Water Jacket for Village Cooperatives",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: mawuli, role: "PL" },
      { person: esther, role: "DE" },
    ],
    leaderAlso: ["AN"],
    details: {
      problemStatement:
        "Shea butter is kneaded by hand for an hour in cold water, which tires the women who make it and gives a different butter each time. Design a machine that kneads one batch the same way in fifteen minutes.",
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
    calendarDaysAgo: 12,
    askedDaysAgo: 14,
  },
  async more(database, idOf) {
    const project = await sampleProject(database, requestId)

    if (project?.status !== "active") {
      return
    }

    const at = { database, projectId: project.id, idOf }

    await forgetMeeting(at)
    await refuseEmail(at)
    await writeMinutes(at)
  },
  previews: [
    {
      screen: "Tasks of the minutes, with one that is late (RDP-488)",
      loginAs: mawuli.email,
      path: "/projects",
      expect:
        'Open the Shea Butter Kneading Machine, whose long name breaks inside its row, then Minutes in the menu, and Tasks. Totals counts 2 items, none resolved, 2 high ones open. "Measure how long one batch is kneaded by hand" has the orange chip "(passed)" with its due date, and the other task has not. Mine shows both. Resolved is saved as it is picked, the task leaves the open ones and the focus goes to the next. The minutes "Kneading drum, first ideas" are Finalized, with Signed off and one correction.',
    },
    {
      screen:
        "A meeting nobody confirmed, and an email that was not sent (RDP-488)",
      loginAs: mawuli.email,
      path: "/projects",
      expect:
        'On the same project, Meetings has "Kneading trials with the women\'s cooperative at Tamale" under Past, Not confirmed. Emails has "Thank you for the visit" under Drafts, Not sent. It opens with "It was not sent." and, on the day of seeding, Try again, and Copy to a new draft.',
    },
  ],
}
