import type { Reader } from "@imhogen/engine/permissions"
import { asc, desc, inArray } from "drizzle-orm"

import { phaseSubmissions, projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { shownState, type ShownPhaseState } from "@/lib/phase-state"

import { openChangesOf } from "./read-changes"

export type PhaseStateRow = {
  projectId: string
  workbook: Workbook
  state: ShownPhaseState
  // The number of the approved work, 1 until it was changed.
  version: number
  // Why it is open for a change, while it says so.
  changeReason?: string
}

// Where every opened phase of these projects stands, the oldest first. One that
// is not in the answer has not opened.
export async function phaseStatesOf(
  database: Reader,
  projectIds: string[]
): Promise<PhaseStateRow[]> {
  if (projectIds.length === 0) {
    return []
  }

  const opened = await database
    .select()
    .from(projectPhases)
    .where(inArray(projectPhases.projectId, projectIds))
    .orderBy(asc(projectPhases.openedAt), asc(projectPhases.workbook))

  const submissions = await database
    .select({
      projectId: phaseSubmissions.projectId,
      workbook: phaseSubmissions.workbook,
      decision: phaseSubmissions.decision,
      submittedAt: phaseSubmissions.submittedAt,
    })
    .from(phaseSubmissions)
    .where(inArray(phaseSubmissions.projectId, projectIds))
    .orderBy(desc(phaseSubmissions.submittedAt))

  const changes = (await openChangesOf(database, projectIds)).filter(
    ({ status }) => status === "approved"
  )

  return opened.map(({ projectId, workbook, state: stored, version }) => {
    const ofPhase = (each: { projectId: string; workbook: Workbook }) =>
      each.projectId === projectId && each.workbook === workbook

    const change = changes.find(ofPhase)

    const state = shownState(
      stored,
      submissions.find(ofPhase),
      change?.decidedAt
    )

    return {
      projectId,
      workbook,
      state,
      version,
      changeReason: state === "open_for_change" ? change?.reason : undefined,
    }
  })
}
