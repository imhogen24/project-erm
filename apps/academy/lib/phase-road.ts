import type { PhaseResult, PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import type { OpenedPhase } from "@/lib/phase-changes"
import {
  phaseOfRoute,
  phasesAfter,
  routes,
  type Phase,
  type ServiceTrack,
} from "@/lib/project-routes"

// The road: the phases a project must go through, as pure functions of its route and
// of the approvals in force. The page shows what they say, and the server asks them
// again inside every change.

// The approval in force of a phase: its latest submission that was approved, also
// while the phase is open for a change.
export type ApprovalInForce = {
  workbook: Workbook
  result: PhaseResult | null
  isThesisOnly: boolean
}

export type OnRoute = {
  track: ServiceTrack
  approvals: readonly ApprovalInForce[]
}

const passes = ({ approvals }: OnRoute, workbook: Workbook) =>
  approvals.some((each) => each.isThesisOnly && each.workbook === workbook)

// From the route's first phase on. After one with a thesis-only pass comes the last.
export function roadOf(of: OnRoute): Phase[] {
  const { phases } = routes[of.track]
  const leap = phases.findIndex(({ workbook }) => passes(of, workbook))

  return leap === -1
    ? phases
    : [...new Set([...phases.slice(0, leap + 1), phases.at(-1)!])]
}

const isOn = (road: readonly Phase[], workbook: Workbook) =>
  road.some((phase) => phase.workbook === workbook)

type Project = OnRoute & { phases: readonly OpenedPhase[] }

const stateOf = ({ phases }: Pick<Project, "phases">, workbook: Workbook) =>
  phases.find((phase) => phase.workbook === workbook)?.state

const isShut = (state: PhaseState | undefined) =>
  state === undefined || state === "skipped"

// Whether a phase is left out: it is off the road and nobody works in it. One that
// was approved before stays approved.
export const isSkipped = (project: Project, workbook: Workbook): boolean =>
  phaseOfRoute(project.track, workbook) !== undefined &&
  isShut(stateOf(project, workbook)) &&
  !isOn(roadOf(project), workbook)

// The phases that are left out, in the order of the route.
export const skippedPhases = (project: Project): Phase[] =>
  routes[project.track].phases.filter(({ workbook }) =>
    isSkipped(project, workbook)
  )

// The phase whose thesis-only pass leaves this one out.
export const skippedBy = (
  project: Project,
  workbook: Workbook
): Phase | undefined =>
  isSkipped(project, workbook)
    ? roadOf(project).find((phase) => passes(project, phase.workbook))
    : undefined

// The phase that opens once this one is approved: the first on the road after it that
// is not approved, if it never opened or is skipped. None for one off the road.
export function opensAfter(
  project: Project,
  approved: Workbook
): Phase | undefined {
  const road = roadOf(project)
  const at = road.findIndex(({ workbook }) => workbook === approved)

  if (at === -1) {
    return undefined
  }

  const next = road
    .slice(at + 1)
    .find(({ workbook }) => stateOf(project, workbook) !== "approved")

  return next && isShut(stateOf(project, next.workbook)) ? next : undefined
}

// The phases between this one and the last of the route.
export const phasesBetween = (track: ServiceTrack, workbook: Workbook) =>
  phasesAfter(track, workbook).slice(0, -1)

// The phases a thesis-only pass of this one puts away: those that are open. One that
// never opened is off the road without a row.
export const phasesToSkip = (
  { track, phases }: Pick<Project, "track" | "phases">,
  workbook: Workbook
): Phase[] =>
  phasesBetween(track, workbook).filter(
    (phase) => stateOf({ phases }, phase.workbook) === "open"
  )
