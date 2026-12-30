import { addComment, listComments } from "@imhogen/engine/comments/comments"
import { createFakeTransport } from "@imhogen/engine/email"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetingMinutes, projectCalendars } from "@/db/schema"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import { dayOf, proposedDates } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { createMinutes } from "@/server/minutes/create-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { calendarsOf } from "@/server/projects/calendar-rows"
import {
  proposeCalendar,
  reopenCalendar,
  sendBackCalendar,
} from "@/server/projects/change-calendar"
import { withdrawSupervisor } from "@/server/projects/invite"
import { supervisorOn } from "@/server/projects/project-people"

import {
  atKnust,
  firstPhase,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { daysAfter, workingDayBefore } from "../seed-minutes"
import {
  sampleProject,
  workingDaysBefore,
  type IdOf,
} from "../seed-supervisors"
import type { Sample } from "./sample"

// Two teams for the states of the screens people work in: one with very long names, a
// calendar that was sent back over the one in force, a task that is late and a comment that
// waits, and one that has no supervisor yet.

const nanaAkua: SeedPerson = {
  name: "Nana Akua Konadu Agyeiwaa Owusu-Ansah Boateng",
  email:
    "nana.akua.konadu.agyeiwaa.owusu-ansah.boateng@engineering.university.example",
  details: atKnust("student", "+233 27 487 4870"),
}

const yaaAsantewaa: SeedPerson = {
  name: "Yaa Asantewaa Donkor",
  email: "water.design@university.example",
  details: atKnust("student", "+233 27 487 4871"),
}

const requestId = "IGA-2026-487"

const withoutSupervisor = `${requestId}-2`

const workspace = "Water Recovery Team 2026"

const HUDDLE = "Weekly Design Huddle — Water Recovery"

const LATE = "Weigh the peel of ten tubers and send the numbers to the team"

const question = `@${nanaAkua.name} does the 65 kg count the water in the tank?`

const REASON =
  "P2 ends in the week of the mid-semester exams. Give it one week more, and take it from P5."

const START = "2027-01-04"

type At = { database: Database; projectId: string; idOf: IdOf }

// Seeding never sends a real email.
const contextOf = async ({ database, idOf }: At, person: SeedPerson) => ({
  database,
  actor: await idOf(person.email),
  transport: createFakeTransport(),
})

// The leader worked on the agreed dates, and the supervisor sent the new ones back. Only
// while nobody has opened a new calendar.
async function returnCalendar(at: At) {
  const { database, projectId } = at

  const calendars = await database
    .select({ id: projectCalendars.id })
    .from(projectCalendars)
    .where(eq(projectCalendars.projectId, projectId))

  const { agreed } = await calendarsOf(database, projectId)

  if (calendars.length !== 1 || !agreed) {
    return
  }

  const leader = await contextOf(at, nanaAkua)

  const openNow = async () => {
    const { open } = await calendarsOf(database, projectId)

    return { calendarId: open!.id, revision: open!.revision }
  }

  await reopenCalendar({
    ctx: leader,
    input: {
      projectId,
      seen: { calendarId: agreed.id, revision: agreed.revision },
    },
  })

  const dates = proposedDates({
    start: START,
    defence: project.details.defenceDate,
    phases: routes["AC-PD"].phases.length,
  })

  // P3 has less than a week, and the last phase ends after the defence.
  dates[1] = "2027-02-10"
  dates[dates.length - 1] = "2027-05-03"

  await proposeCalendar({
    ctx: leader,
    input: {
      projectId,
      seen: await openNow(),
      form: {
        startDate: START,
        dates: Object.fromEntries(
          routes["AC-PD"].phases.map(({ number }, index) => [
            number,
            dates[index]!,
          ])
        ),
      },
    },
    now: workingDaysBefore(2, new Date()),
  })

  await sendBackCalendar({
    ctx: await contextOf(at, mensahBonsu),
    input: { projectId, seen: await openNow(), reason: REASON },
    now: workingDaysBefore(1, new Date()),
  })
}

async function ask(at: At) {
  const { database, projectId } = at
  const ctx = await contextOf(at, mensahBonsu)
  const recordId = await currentRecordId(database, projectId, DESIGN_BRIEF)

  // Null for someone who is no longer on the project.
  const threads = recordId && (await listComments({ ctx, input: { recordId } }))

  if (!recordId || !threads || threads.some(({ body }) => body === question)) {
    return
  }

  await addComment({ ctx, input: { recordId, body: question } })
}

// A huddle of last week, finished, with a task that was due before today. One a seed made
// and stopped goes on where it was.
async function holdHuddle(at: At) {
  const { database, projectId, idOf } = at
  const ctx = await contextOf(at, yaaAsantewaa)
  const leader = await idOf(nanaAkua.email)
  const writer = ctx.actor
  const supervisor = await idOf(mensahBonsu.email)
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
    date: dayOf(workingDaysBefore(4, new Date())),
    start: "16:00",
    end: "16:30",
    zone: DEFAULT_ZONE,
  }

  if (!(await huddleNow())) {
    await createMinutes({
      ctx,
      input: {
        projectId,
        workbook: "02A",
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
        facilitator: leader,
        noteTaker: writer,
        recordingAgreed: false,
        attendance: [
          { name: leader, attendance: "Present" },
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
            completed: "Sized the settling tank for 500 litres of wash water.",
            blocker: "None",
            reference: "AC-PD.P1",
            syncStatus: "On Track",
          },
        ],
        tasks: [
          {
            action: LATE,
            assignee: leader,
            dueDate: workingDayBefore(today),
            priority: "High",
            status: "Open",
          },
          {
            action: "Ask the cooperative how often it changes the wash water",
            assignee: leader,
            dueDate: daysAfter(today, 6),
            priority: "Medium",
            status: "In progress",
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

// Dropped by the leader before they answered. Not again once somebody else was asked.
async function dropSupervisor(at: At) {
  const { database, projectId } = at
  const asked = await supervisorOn(database, projectId)

  if (asked?.id === (await at.idOf(mensahBonsu.email))) {
    await withdrawSupervisor({
      ctx: await contextOf(at, yaaAsantewaa),
      input: { projectId },
    })
  }
}

const supervisor = {
  name: mensahBonsu.name,
  email: mensahBonsu.email,
  phone: "+233 50 123 4567",
  title: "Senior Lecturer (Course PM)",
}

const project: SeedProject = {
  requestId,
  name: "Continuous Cassava Peeling, Washing and Grating Machine with Water Recovery for the Techiman Processing Cooperatives",
  serviceTrack: "AC-PD",
  workspace,
  team: [
    { person: nanaAkua, role: "PL" },
    { person: yaaAsantewaa, role: "DE" },
  ],
  leaderAlso: ["AN"],
  details: {
    problemStatement:
      "Cooperatives around Techiman use 4 litres of clean water to wash each kilogram of peeled cassava, and in the dry season they buy it by the tank. Design a peeler that washes with the water it recovers.",
    academicLevel: "final_year_capstone",
    defenceDate: "2027-04-26",
    durationWeeks: 16,
    output: "machine",
  },
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor,
  supervisorAccepted: mensahBonsu,
  proposedFrom: START,
  isAgreed: true,
  calendarDaysAgo: 8,
  askedDaysAgo: 9,
}

export const workScreensSample: Sample = {
  people: [nanaAkua, yaaAsantewaa],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: yaaAsantewaa,
      members: [nanaAkua],
    },
  ],
  project,
  alsoProject: [
    {
      requestId: withoutSupervisor,
      name: "Settling Tank for Cassava Wash Water",
      serviceTrack: "AC-PD",
      workspace,
      team: [{ person: yaaAsantewaa, role: "PL" }],
      leaderAlso: ["DE"],
      details: {
        problemStatement:
          "Wash water from cassava carries starch and cyanide into the drains behind the market. Design a tank that settles the starch out, so it can be sold and the water used again.",
        academicLevel: "final_year_capstone",
        defenceDate: "2027-05-14",
        durationWeeks: 16,
        output: "machine",
      },
      teamKind: "university_course",
      group: "knustMechanical",
      supervisor,
      supervisorAccepted: mensahBonsu,
      askedDaysAgo: 3,
    },
  ],
  screens: [
    { requestId, records: firstPhase(nanaAkua, yaaAsantewaa).slice(0, 1) },
  ],
  async more(database, idOf) {
    const [long, alone] = await Promise.all([
      sampleProject(database, requestId),
      sampleProject(database, withoutSupervisor),
    ])

    if (long?.status === "active") {
      const at = { database, projectId: long.id, idOf }

      await returnCalendar(at)
      await ask(at)
      await holdHuddle(at)
    }

    if (alone?.status === "active") {
      await dropSupervisor({ database, projectId: alone.id, idOf })
    }
  },
  previews: [
    {
      screen: "Inbox, late and with a comment (RDP-487)",
      loginAs: nanaAkua.email,
      path: "/inbox",
      expect: `"3 waiting". First "${LATE}", ACT-01, its date in red, as it has passed, with its status, Open. The comment "Dr. K. Mensah-Bonsu mentioned you on P1.1 Design Brief" has the one lit sign and what was asked in a panel of its own, with Done; the row opens the comment. The second task is due in 6 days. Resolved takes a task away and the focus goes to the next list, or to Done. On a phone each row has what to do first, then its facts, then its list or Done. Check light, dark, the keyboard alone and 320 to 1920px. Reset the database afterwards.`,
    },
    {
      screen: "Calendar, sent back (RDP-487)",
      loginAs: nanaAkua.email,
      path: `/projects/<the id of ${requestId}, from its tile>/calendar`,
      expect: `Sent back, with "${REASON}" above it. Each phase is drawn where it stands in the 16 weeks, on one scale, with the defence on 26 Apr 2027 as an orange line. P3 and P7 are red, with "P3 has less than a week." and "The last phase ends after the defence." under their dates. Picking a date moves the bars at once. Spread the phases again, Save draft and Propose to supervisor (white) stay in view at the foot. Under it "Agreed calendar, from 4 Jan 2027" is text. Leaving with a date changed asks first. As supervisor.cl3@university.example the same page only reads until it is proposed again, then has Send back and Agree. On a phone each phase has its bar over its dates. Check light, dark and 320 to 1920px. Reset the database afterwards.`,
    },
    {
      screen: "Team, without a supervisor (RDP-487)",
      loginAs: yaaAsantewaa.email,
      path: `/projects/<the id of ${withoutSupervisor}, from its tile>/team`,
      expect:
        'The first thing is the panel Supervisor with the page\'s only light: "No supervisor yet", "No phase opens without one." and Invite supervisor, the one white button. Then Students 1, with "Nobody yet: AN Analysis & Simulation Engineer, CA CAD & Drafting Specialist, TE Prototype & Test Engineer" beside an empty place and Invite student, then "No observers yet". Once somebody is invited the panel is quiet and has their name, Pending, whom the confirmation waits for, Invite someone else, Send again and Withdraw. IGA-2026-487 has the very long names. Check light, dark and 320 to 1920px. Reset the database afterwards.',
    },
  ],
}
