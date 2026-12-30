import type { Workbook } from "@/db/workbook-list"
import { roadOf } from "@/lib/phase-road"
import { isApproved, type ShownPhaseState } from "@/lib/phase-state"
import { routes, type Phase, type ServiceTrack } from "@/lib/project-routes"

// Where a phase that opened stands, as phaseStatesOf reads it.
export type OpenedState = {
  workbook: Workbook
  state: ShownPhaseState
  isThesisOnly: boolean
}

// How far along its road a project is: each phase of the road, in order, and how many of
// them are approved. The dial on Your projects and on Overview is drawn from it.
export type Progress = {
  approved: number
  total: number
  parts: ("done" | "open" | "waiting")[]
}

const stateOf = (opened: readonly OpenedState[], { workbook }: Phase) =>
  opened.find((each) => each.workbook === workbook)?.state

// The phases of the project's road, without those a thesis-only pass leaves out. One that
// was approved before it was left out stays.
export function phasesOnRoad(
  track: ServiceTrack,
  opened: readonly OpenedState[]
): Phase[] {
  const road = roadOf({
    track,
    approvals: opened.flatMap(({ workbook, isThesisOnly }) =>
      isThesisOnly ? [{ workbook, isThesisOnly, result: null }] : []
    ),
  })

  return routes[track].phases.filter((phase) => {
    const state = stateOf(opened, phase)

    return (
      road.includes(phase) ||
      (state !== undefined && state !== "skipped" && state !== "not_open")
    )
  })
}

export function progressOf(
  track: ServiceTrack,
  opened: readonly OpenedState[]
): Progress {
  const parts = phasesOnRoad(track, opened).map((phase) => {
    const state = stateOf(opened, phase)

    if (state === undefined || state === "not_open" || state === "skipped") {
      return "waiting"
    }

    return isApproved(state) ? "done" : "open"
  })

  return {
    approved: parts.filter((part) => part === "done").length,
    total: parts.length,
    parts,
  }
}

// The first phase that has not opened, and the one that must be approved before it does.
// Before the first phase of all comes the set-up, so that one has none.
export function opensNext(
  track: ServiceTrack,
  opened: readonly OpenedState[]
): { phase: Phase; after?: Phase } | undefined {
  const road = phasesOnRoad(track, opened)

  const at = road.findIndex((phase) => {
    const state = stateOf(opened, phase)

    return state === undefined || state === "not_open" || state === "skipped"
  })

  return at === -1 ? undefined : { phase: road[at]!, after: road[at - 1] }
}

// Said beside a phase that is not open, on Overview and on its own page. Before the first
// phase comes the set-up.
export const opensWhen = (after: Phase | undefined) =>
  after
    ? `Opens when P${after.number} is approved`
    : "Opens when the setup is done"
