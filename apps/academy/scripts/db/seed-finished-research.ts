import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projectInvitations, projects } from "@/db/schema"
import { PASS } from "@/lib/phase-audit"
import { RESEARCH_PARITY, RESEARCH_VAULT, toolIdOf } from "@/lib/tool-id"
import { linksFrom } from "@/server/linked/links"
import { readStart } from "@/server/linked/read-linked"
import { startLinked } from "@/server/linked/start-linked"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { LIMITS, YES } from "@/workbooks/04H/vault-tables"

import { handInPhases } from "./hand-in-phases"
import {
  researchClosingScreens,
  researchFeedback,
  sampleResearchVault,
} from "./research-closing-answers"
import type { SeedPerson } from "./seed-data"
import { seedPaidFee } from "./seed-paid-fee"
import {
  addCalendar,
  AFTER_EVERY_SAMPLE,
  agreeFirstCalendar,
  raiseCounter,
} from "./seed-projects"
import { fillScreens } from "./seed-screens"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"
import { seedThesisReview } from "./seed-thesis-review"
import { CHAPTER_IDS } from "./short-chapters"

// The project is numbered by the day it starts, and the sample IDs are those of 2026.
const LAST_START = new Date("2026-12-31T12:00:00Z")

const LINE = "HND-02"

const LINE_DATES = { defenceDate: "2027-06-28", durationWeeks: "20" }

// How many working days before the seed each step was.
const DAYS = {
  handedOver: 4,
  reviewed: 3,
  paid: 2,
  submitted: 2,
  approved: 1,
  started: 1,
  accepted: 0,
} as const

type Finished = {
  requestId: string
  leader: SeedPerson
  supervisor: SeedPerson
}

// Seeding never sends a real email.
const asPeople =
  (database: Database, idOf: IdOf) =>
  async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

// Takes a research project whose last phase is open to its final approval, with GHS 320
// paid by its leader, and starts the new line of HND-02 from it. Each step is one of the
// app's own, and runs only on what is not there yet.
export async function seedFinishedResearch(
  database: Database,
  idOf: IdOf,
  {
    audits,
    ...finished
  }: Finished & {
    // The rows of its cross-phase audit, each with what it explains.
    audits: readonly { explanation: string }[]
  }
): Promise<void> {
  const { requestId, leader, supervisor } = finished
  const found = await sampleProject(database, requestId)

  if (!found) {
    return
  }

  if (found.status === "active") {
    await closeResearch(database, idOf, {
      ...finished,
      projectId: found.id,
      audits,
    })
  }

  const [now] = await database
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, found.id))

  // Somebody changed it by hand.
  if (now?.status !== "completed") {
    return
  }

  await startLine(database, idOf, {
    projectId: found.id,
    leader,
    supervisor,
  })
}

async function closeResearch(
  database: Database,
  idOf: IdOf,
  {
    projectId,
    requestId,
    leader,
    supervisor,
    audits,
  }: Finished & {
    projectId: string
    audits: readonly { explanation: string }[]
  }
): Promise<void> {
  const as = asPeople(database, idOf)
  const team = await as(leader)

  await fillScreens(
    database,
    {
      projectId,
      requestId,
      records: [
        {
          by: leader,
          toolId: RESEARCH_PARITY,
          values: { audits: audits.map((row) => ({ ...row, check: PASS })) },
        },
        ...researchClosingScreens(leader).map((record) =>
          record.toolId === RESEARCH_VAULT
            ? {
                ...record,
                values: {
                  ...sampleResearchVault,
                  limits: LIMITS.map((row) => ({ ...row, confirmed: YES })),
                },
              }
            : record
        ),
      ],
    },
    idOf
  )
  await seedThesisReview(projectId, {
    team,
    lecturer: await as(supervisor),
    reviewed: CHAPTER_IDS.map((id) => ({
      toolId: toolIdOf("04H", id),
      handedOver: DAYS.handedOver,
      approved: DAYS.reviewed,
    })),
    feedback: researchFeedback.map((point) => ({
      ...point,
      answered: point.answered && { ...point.answered, daysAgo: 3 },
      closed: DAYS.reviewed,
    })),
  })
  // The final approval waits for it.
  await seedPaidFee(database, {
    projectId,
    payer: team.actor,
    paidAt: workingDaysBefore(DAYS.paid, new Date()),
    bought: "research_with_design",
  })
  await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-RD",
    leader,
    supervisor,
    phases: [
      {
        workbook: "04H",
        roles: ["PL", "DE", "TE"],
        // Filled in already.
        records: [],
        submitted: DAYS.submitted,
        approved: DAYS.approved,
      },
    ],
  })
}

// The line of HND-02, with its supervisor and its calendar, so its first phase is open.
// Nothing is saved in it.
async function startLine(
  database: Database,
  idOf: IdOf,
  {
    projectId,
    leader,
    supervisor,
  }: Omit<Finished, "requestId"> & { projectId: string }
): Promise<void> {
  const as = asPeople(database, idOf)

  const started = async () =>
    (await linksFrom(database, projectId)).find(
      ({ link }) => link.resultId === LINE
    )?.project

  if (!(await started())) {
    const ctx = await as(leader)
    const input = { projectId, resultId: LINE }
    const start = await readStart({ ctx, input })

    // Such as another project that took its place in the workspace.
    if (start.refused !== undefined) {
      return
    }

    // The app numbers it, after the number of every sample, each of which is there already.
    await raiseCounter(database, AFTER_EVERY_SAMPLE)
    await startLinked({
      ctx,
      input: {
        ...input,
        form: { ...start.startsAs, ...LINE_DATES },
        students: start.students.map(({ id }) => id),
      },
      now: new Date(
        Math.min(
          workingDaysBefore(DAYS.started, new Date()).getTime(),
          LAST_START.getTime()
        )
      ),
    })
  }

  const made = (await started())!

  // One that was closed early by hand stays so.
  if (made.status !== "active") {
    return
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
      now: workingDaysBefore(DAYS.accepted, new Date()),
    })
  }

  const calendar = {
    team: [{ person: leader }] as const,
    serviceTrack: made.serviceTrack,
    details: { defenceDate: LINE_DATES.defenceDate },
    proposedFrom: "2027-01-11",
    isAgreed: true,
    supervisorAccepted: supervisor,
    calendarDaysAgo: DAYS.accepted,
  }

  await addCalendar(database, made.id, calendar, { idOf })
  await agreeFirstCalendar(database, made.id, calendar, { idOf })
}
