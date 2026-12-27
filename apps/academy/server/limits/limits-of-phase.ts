import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq } from "drizzle-orm"

import { phaseSubmissions, projectPhases } from "@/db/schema"
import { isApproved } from "@/lib/phase-state"
import type { LimitsNow } from "@/lib/project-limits"
import { keptVersionsOf } from "@/server/phases/kept-versions"
import type { PhaseStateRow } from "@/server/phases/phase-states"

import { limitsNow, withStarts } from "./read-limits"

type PhaseOf = Pick<PhaseStateRow, "projectId" | "workbook">

// What the last approval was based on.
async function lastApproved(
  database: Reader,
  { projectId, workbook }: PhaseOf
) {
  const [submission] = await database
    .select({ limitValues: phaseSubmissions.limitValues })
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, workbook),
        eq(phaseSubmissions.decision, "approved")
      )
    )
    .orderBy(desc(phaseSubmissions.submittedAt))
    .limit(1)

  return submission
}

// The limits a phase's screens follow: as they are now, or, once it is approved,
// those kept with its approval: of the version that was put back, or else of the
// last one approved, as its page has it. One approved with no submission, as only a
// sample project is, has none kept.
export async function limitsOfPhase(
  database: Reader,
  {
    projectId,
    workbook,
    state,
    version,
  }: PhaseOf & Pick<PhaseStateRow, "state" | "version">
): Promise<LimitsNow> {
  const phase = { projectId, workbook }

  if (!isApproved(state)) {
    return limitsNow(database, projectId)
  }

  const back = (await keptVersionsOf(database, phase)).find(
    ({ number }) => number === version
  )

  const approved = back?.submission ?? (await lastApproved(database, phase))

  return approved
    ? withStarts(approved.limitValues)
    : limitsNow(database, projectId)
}

// The same for whoever has only the project and the workbook, by the state as it is
// stored: a thesis-only pass is an approval too.
export async function limitsOfWorkbook(
  database: Reader,
  { projectId, workbook }: PhaseOf
): Promise<LimitsNow> {
  const [stored] = await database
    .select({ state: projectPhases.state, version: projectPhases.version })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook)
      )
    )

  return stored?.state === "approved"
    ? limitsOfPhase(database, {
        projectId,
        workbook,
        state: "approved",
        version: stored.version,
      })
    : limitsNow(database, projectId)
}
