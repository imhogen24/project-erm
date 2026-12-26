import type { Reader } from "@imhogen/engine/permissions"
import { asc, desc, inArray } from "drizzle-orm"

import { phaseSubmissions, projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { shownState, type ShownPhaseState } from "@/lib/phase-state"

export type PhaseStateRow = {
  projectId: string
  workbook: Workbook
  state: ShownPhaseState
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
    })
    .from(phaseSubmissions)
    .where(inArray(phaseSubmissions.projectId, projectIds))
    .orderBy(desc(phaseSubmissions.submittedAt))

  return opened.map(({ projectId, workbook, state }) => ({
    projectId,
    workbook,
    state: shownState(
      state,
      submissions.find(
        (each) => each.projectId === projectId && each.workbook === workbook
      )?.decision
    ),
  }))
}
