import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseReleases, phaseSubmissions, projectLimits } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import type { SigningRole } from "@/lib/phase-signers"
import { changeLimit } from "@/server/limits/change-limit"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { seededLine, type SeedPerson } from "./seed-data"
import { linePhaseRecords } from "./seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "./seed-equipment"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

// How many working days before the first seed each step was. The calendar was agreed
// before them.
const DAYS_AGO: LineDays = { firstApproved: 6, submitted: 3, approved: 1 }

type LineDays = Record<"firstApproved" | "submitted" | "approved", number>

export type SeededLine = Record<
  "leader" | "analyst" | "supervisor",
  SeedPerson
> & { requestId: string; variant?: "flour" | "gari" }

// The flour line whose P3 and list of equipment are approved, so that its three
// custom machines can start linked projects. Runs after seedProjects, which opens its
// first phase, P3. Each step runs only on what the one before it left.
export const seedLinked = (database: Database, idOf: IdOf): Promise<void> =>
  seedLine(database, idOf, seededLine, DAYS_AGO)

// The same for any sample line, approving P3 through the app's steps and then its
// list of equipment in P4.
export async function seedLine(
  database: Database,
  idOf: IdOf,
  { requestId, leader, analyst, supervisor, variant = "flour" }: SeededLine,
  daysAgo: LineDays
): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const projectId = project.id
  const today = new Date()
  const flow = { projectId, workbook: "03C" as const }
  const list = { projectId, workbook: "03D" as const }

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const leads = await as(leader)
  const analyses = await as(analyst)
  const supervises = await as(supervisor)

  const held = [
    ...(await rolesOn(database, leads.actor, projectId)),
    ...(await rolesOn(database, analyses.actor, projectId)),
  ]

  const stateOf = async (workbook: "03C" | "03D") =>
    (await phasesOf(database, projectId)).find(
      (phase) => phase.workbook === workbook
    )?.state

  // Someone may have changed the team, its supervisor or the work by hand.
  if (
    !["PL", "DE", "AN"].every((role) => held.some((each) => each === role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: supervises.actor,
    }))
  ) {
    return
  }

  const submissionsOf = (workbook: Workbook) =>
    database
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, projectId),
          eq(phaseSubmissions.workbook, workbook)
        )
      )

  const signers: [
    [SeedContext, SigningRole],
    [SeedContext, SigningRole],
    [SeedContext, SigningRole],
  ] = [
    [leads, "PL"],
    [leads, "DE"],
    [analyses, "AN"],
  ]

  const firstApprovedAt = workingDaysBefore(daysAgo.firstApproved, today)
  const firstSubmittedAt = new Date(firstApprovedAt.getTime() - 60 * 60 * 1000)

  if (
    (await stateOf("03C")) === "open" &&
    (await submissionsOf("03C")).length === 0
  ) {
    await fillScreens(
      database,
      {
        projectId,
        requestId,
        records: linePhaseRecords(leader, variant),
      },
      idOf
    )

    await tickReleases(leads, flow, firstSubmittedAt)
    await submitPhaseWith({
      at: flow,
      signers,
      daysAgo: daysAgo.firstApproved,
      now: firstSubmittedAt,
      today,
    })
  }

  const flowSubmissions = await submissionsOf("03C")

  const [waitingFlow] = flowSubmissions.filter(
    ({ decision }) => decision === null
  )

  if (
    flowSubmissions.length === 1 &&
    waitingFlow &&
    (await stateOf("03C")) === "in_review"
  ) {
    await approvePhase({
      ctx: supervises,
      input: { ...flow, submissionId: waitingFlow.id },
      now: firstApprovedAt,
    })
  }

  if (
    (await stateOf("03D")) === "open" &&
    (await submissionsOf("03D")).length === 0
  ) {
    const existingLimits = await database
      .select({ limit: projectLimits.limit })
      .from(projectLimits)
      .where(eq(projectLimits.projectId, projectId))

    for (const entry of sampleSiteSupplyLimits) {
      if (!existingLimits.some((each) => each.limit === entry.limit)) {
        await changeLimit({
          ctx: supervises,
          input: { projectId, ...entry },
          now: workingDaysBefore(daysAgo.submitted, today),
        })
      }
    }

    await fillScreens(
      database,
      { projectId, requestId, records: equipmentPhaseRecords(leader) },
      idOf
    )
    await submitList({
      projectId,
      signers,
      daysAgo: daysAgo.submitted,
      today,
    })
  }

  const all = await submissionsOf("03D")
  const [waiting] = all.filter(({ decision }) => decision === null)

  if (all.length === 1 && waiting && (await stateOf("03D")) === "in_review") {
    await approvePhase({
      ctx: supervises,
      input: { ...list, submissionId: waiting.id },
      now: workingDaysBefore(daysAgo.approved, today),
    })
  }
}

type SeedContext = {
  database: Database
  actor: string
  transport: ReturnType<typeof createFakeTransport>
}

// Yes to each row of the release list that has no Yes, such as after a change, which
// empties it.
async function tickReleases(
  ctx: SeedContext,
  { projectId, workbook }: { projectId: string; workbook: Workbook },
  now: Date
) {
  const ticked = await ctx.database
    .select({ item: phaseReleases.item })
    .from(phaseReleases)
    .where(
      and(
        eq(phaseReleases.projectId, projectId),
        eq(phaseReleases.workbook, workbook),
        eq(phaseReleases.isChecked, true)
      )
    )

  for (const { id: item } of gateOf(workbook).releases) {
    if (!ticked.some((each) => each.item === item)) {
      await tickRelease({
        ctx,
        input: { projectId, workbook, item, isChecked: true },
        now,
      })
    }
  }
}

async function submitPhaseWith({
  at,
  signers,
  daysAgo,
  now,
  today,
}: {
  at: { projectId: string; workbook: Workbook }
  signers: [
    [SeedContext, SigningRole],
    ...(readonly [SeedContext, SigningRole])[],
  ]
  daysAgo: number
  now: Date
  today: Date
}): Promise<boolean> {
  const [[submits]] = signers

  for (const [ctx, role] of signers) {
    const { version, signOffs, isComplete } = await readPhase({
      ctx,
      input: at,
    })

    if (!isComplete) {
      return false
    }

    if (!signOffs.some((row) => row.key === role && row.date)) {
      await signPhase({
        ctx,
        input: { ...at, role, version, comment: "" },
        now,
      })
    }
  }

  await startScreens(submits.database, at, daysAgo, today)
  await submitPhase({ ctx: submits, input: at, now })

  return true
}

// Answers the release list of the equipment, signs for each role that has not, and
// submits the phase, unless someone changed an answer by hand.
export async function submitList({
  projectId,
  signers,
  daysAgo,
  today,
}: {
  projectId: string
  // The first one submits.
  signers: [
    [SeedContext, SigningRole],
    ...(readonly [SeedContext, SigningRole])[],
  ]
  daysAgo: number
  today: Date
}): Promise<boolean> {
  const at = { projectId, workbook: "03D" as const }
  const now = workingDaysBefore(daysAgo, today)

  await tickReleases(signers[0][0], at, now)

  return submitPhaseWith({ at, signers, daysAgo, now, today })
}
