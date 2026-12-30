import type { Reader } from "@imhogen/engine/permissions"
import { asc, desc, inArray } from "drizzle-orm"

import { phaseSubmissions, projectPhases, projects } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { isSkipped } from "@/lib/phase-road"
import { shownState, type ShownPhaseState } from "@/lib/phase-state"

import { approvalsInForce } from "./approvals"
import { openChangesOf } from "./read-changes"

export type PhaseStateRow = {
  projectId: string
  workbook: Workbook
  state: ShownPhaseState
  // The number of the approved work, 1 until it was changed.
  version: number
  // Whether its approval in force is a thesis-only pass, also while it is open for a
  // change: the phases after it are off the road (roadOf).
  isThesisOnly: boolean
  // Why it is open for a change, while it says so.
  changeReason?: string
}

// Where every opened phase of these projects stands, the oldest first. One that
// is not in the answer has not opened; skippedPhases (lib/phase-road.ts) says whether
// it was skipped.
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

  const tracks = await database
    .select({ id: projects.id, track: projects.serviceTrack })
    .from(projects)
    .where(inArray(projects.id, projectIds))

  const approvals = await approvalsInForce(database, projectIds)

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

    const ofProject = (each: { projectId: string }) =>
      each.projectId === projectId

    const isThesisOnly = approvals.find(ofPhase)?.isThesisOnly ?? false

    const state = shownState(stored, {
      last: submissions.find(ofPhase),
      reopenedAt: change?.decidedAt,
      isLeftOut: isSkipped(
        {
          track: tracks.find(({ id }) => id === projectId)!.track,
          phases: opened.filter(ofProject),
          approvals: approvals.filter(ofProject),
        },
        workbook
      ),
      isThesisOnly,
    })

    return {
      projectId,
      workbook,
      state,
      version,
      isThesisOnly,
      changeReason: state === "open_for_change" ? change?.reason : undefined,
    }
  })
}
