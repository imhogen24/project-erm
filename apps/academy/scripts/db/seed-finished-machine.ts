import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projectInvitations } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import { changeLimit } from "@/server/limits/change-limit"
import { limitsNow } from "@/server/limits/read-limits"
import { linksFrom } from "@/server/linked/links"
import { readStart } from "@/server/linked/read-linked"
import { startLinked } from "@/server/linked/start-linked"
import { acceptInvitation } from "@/server/projects/answer-invitation"

import { handInPhases } from "./hand-in-phases"
import { completeProductPhases } from "./peeler-answers"
import { controlPhaseRecords } from "./seed-controls"
import type { SeedPerson } from "./seed-data"
import { equipmentPhaseRecords, sampleSiteSupplyLimits } from "./seed-equipment"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "./seed-factory-layout"
import { handInClosing } from "./seed-final-approval"
import {
  addCalendar,
  AFTER_EVERY_SAMPLE,
  agreeFirstCalendar,
  raiseCounter,
} from "./seed-projects"
import { fillScreens } from "./seed-screens"
import { workingDaysBefore, type IdOf } from "./seed-supervisors"

// The machine of the line that nobody sells.
const PEELER = "EQ-02"

// The project is numbered by the day it starts, and the sample IDs are those of 2026.
const LAST_START = new Date("2026-12-31T12:00:00Z")

const MACHINE_DATES = { defenceDate: "2027-04-26", durationWeeks: "16" }

// How many working days before the seed each step was: submitted, then approved. P3 of the
// line and its calendar were agreed before them.
const LINE_DAYS = { "03D": [44, 42], "03E": [37, 36], "03F": [10, 9] } as const

const STARTED = 41

const ACCEPTED = 40

const MACHINE_DAYS: Parameters<typeof completeProductPhases>[1] = {
  "02A": [38, 37],
  "02B": [34, 33],
  "02C": [30, 29],
  "02D": [26, 25],
  "02E": [20, 19],
  "02F": [13, 12],
}

const CLOSING_DAYS = { handedOver: 7, reviewed: 6, submitted: 5, approved: 3 }

type Line = {
  requestId: string
  // Holds every role of a student on both projects.
  leader: SeedPerson
  supervisor: SeedPerson
  // Whether P6 of the line is approved, or only filled in.
  isLayoutApproved: boolean
  // Whether the machine has its final approval, or waits for it.
  isMachineFinished: boolean
}

// A process line whose P3 is approved, brought to P6, and the project of its peeler,
// brought to its final approval, all through the app's own steps. Each step runs only on
// what the one before it left, so a second run changes nothing.
export async function seedFinishedMachine(
  database: Database,
  idOf: IdOf,
  { requestId, leader, supervisor, ...asked }: Line
): Promise<void> {
  const people = { leader, supervisor }
  const layoutSigners: SigningRole[] = ["PL", "AN", "CA"]

  const [listDays, controlDays, layoutDays] = [
    LINE_DAYS["03D"],
    LINE_DAYS["03E"],
    LINE_DAYS["03F"],
  ].map(([submitted, approved]) => ({ submitted, approved }))

  const listed = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PR-B",
    ...people,
    phases: [
      {
        workbook: "03D",
        roles: ["PL", "DE", "AN"],
        records: equipmentPhaseRecords(leader),
        limits: sampleSiteSupplyLimits,
        ...listDays!,
      },
    ],
  })

  if (!listed) {
    return
  }

  const machine = await startMachine(database, idOf, {
    projectId: listed.projectId,
    ...people,
  })

  const laidOut = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PR-B",
    ...people,
    phases: [
      {
        workbook: "03E",
        roles: layoutSigners,
        records: controlPhaseRecords(leader),
        ...controlDays!,
      },
      ...(asked.isLayoutApproved
        ? [
            {
              workbook: "03F" as const,
              roles: layoutSigners,
              records: factoryLayoutRecords(leader),
              limits: [sampleTargetThroughput],
              ...layoutDays!,
            },
          ]
        : []),
    ],
  })

  if (laidOut && !asked.isLayoutApproved) {
    const { projectId } = laidOut
    const { limit } = sampleTargetThroughput

    if ((await limitsNow(database, projectId))[limit] === null) {
      await changeLimit({
        ctx: {
          database,
          actor: await idOf(supervisor.email),
          transport: createFakeTransport(),
        },
        input: { projectId, ...sampleTargetThroughput },
        now: workingDaysBefore(layoutDays!.submitted, new Date()),
      })
    }

    await fillScreens(
      database,
      {
        projectId,
        requestId,
        records: factoryLayoutRecords(leader),
      },
      idOf
    )
    await laidOut.tickOnce("03F", ["REL-01", "REL-02", "REL-03", "REL-04"])
  }

  if (machine) {
    await finishMachine(database, idOf, {
      machine,
      ...people,
      isFinished: asked.isMachineFinished,
    })
  }
}

type People = Pick<Line, "leader" | "supervisor">

type Machine = { id: string; requestId: string; name: string }

// The project the leader started from the peeler, with its supervisor and its calendar.
async function startMachine(
  database: Database,
  idOf: IdOf,
  { projectId, leader, supervisor }: People & { projectId: string }
): Promise<Machine | undefined> {
  const at = (daysAgo: number) => workingDaysBefore(daysAgo, new Date())

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const started = async () =>
    (await linksFrom(database, projectId)).find(
      ({ link }) => link.resultId === PEELER
    )?.project

  if (!(await started())) {
    const ctx = await as(leader)
    const input = { projectId, resultId: PEELER }
    const start = await readStart({ ctx, input })

    // Such as another project that took its place in the workspace.
    if (start.refused !== undefined) {
      return undefined
    }

    // The app numbers it, after the number of every sample, each of which is there already.
    await raiseCounter(database, AFTER_EVERY_SAMPLE)
    await startLinked({
      ctx,
      input: {
        ...input,
        form: { ...start.startsAs, ...MACHINE_DATES },
        students: start.students.map(({ id }) => id),
      },
      now: new Date(Math.min(at(STARTED).getTime(), LAST_START.getTime())),
    })
  }

  const made = (await started())!

  if (made.status !== "active") {
    return made
  }

  const [invitation] = await database
    .select({ id: projectInvitations.id })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, made.id),
        eq(projectInvitations.email, supervisor.email),
        eq(projectInvitations.status, "pending")
      )
    )

  if (invitation) {
    await acceptInvitation({
      ctx: await as(supervisor),
      input: { invitationId: invitation.id },
      now: at(ACCEPTED),
    })
  }

  const calendar = {
    team: [{ person: leader }] as const,
    serviceTrack: made.serviceTrack,
    details: { defenceDate: MACHINE_DATES.defenceDate },
    proposedFrom: "2027-01-04",
    isAgreed: true,
    supervisorAccepted: supervisor,
    calendarDaysAgo: ACCEPTED,
  }

  await addCalendar(database, made.id, calendar, { idOf })
  await agreeFirstCalendar(database, made.id, calendar, { idOf })

  return made
}

// P1 to P6 with everything passed, then P7 submitted, and approved when it is finished.
async function finishMachine(
  database: Database,
  idOf: IdOf,
  {
    machine: { requestId, name },
    leader,
    supervisor,
    isFinished,
  }: People & { machine: Machine; isFinished: boolean }
): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    name,
    serviceTrack: "AC-PD",
    leader,
    supervisor,
    phases: completeProductPhases(leader, MACHINE_DAYS),
  })

  if (!reached) {
    return
  }

  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const today = new Date()
  const at = (daysAgo: number) => workingDaysBefore(daysAgo, today)
  const student = await as(leader)

  await handInClosing(database, idOf, {
    projectId: reached.projectId,
    requestId,
    name: "A guarded cassava peeler and grater",
    deck: "cassava-peeler-defence",
    by: leader,
    leader: student,
    second: student,
    lecturer: await as(supervisor),
    handedOver: at(CLOSING_DAYS.handedOver),
    reviewed: at(CLOSING_DAYS.reviewed),
    submitted: at(CLOSING_DAYS.submitted),
    approved: isFinished ? at(CLOSING_DAYS.approved) : undefined,
  })
}
