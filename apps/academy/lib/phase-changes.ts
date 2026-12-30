import type { PhaseChangeStatus, PhaseState } from "@/db/project-lists"
import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  isSkipped,
  phasesBetween,
  roadOf,
  type ApprovalInForce,
} from "@/lib/phase-road"
import { routes, type Phase } from "@/lib/project-routes"
import { refusals } from "@/lib/screen-refusals"

// The rules of changing an approved phase, as pure functions of the project's
// opened phases and its open change requests. The page shows what they say, and
// the server asks them again inside every change.

export type OpenedPhase = { workbook: Workbook; state: PhaseState }

export type OpenChange = { workbook: Workbook; status: PhaseChangeStatus }

// A mark that is not closed: `workbook` used data that changed in `changedIn`.
export type OpenMark = {
  workbook: Workbook
  changedIn: Workbook
  isAnswered: boolean
}

type Project = {
  track: ServiceTrack
  phases: readonly OpenedPhase[]
  // Those that wait, and those approved whose phase is not approved again yet.
  openChanges: readonly OpenChange[]
  // Of each phase that was submitted and approved (lib/phase-road.ts).
  approvals: readonly ApprovalInForce[]
}

export const changeMessages = {
  notApproved: "This phase is not approved, so it needs no change request.",
  // Its change could never be put back, as nothing was kept of it.
  neverSubmitted:
    "This phase was approved without being submitted, so it cannot be changed.",
  requestedAlready: "A change to this phase was already requested.",
  finalApproval: refusals.finalApproval,
  closingFeeOwed: "The closing fee is not settled yet.",
  decidedAlready: "This request was already decided.",
  withdrawn: "This request was withdrawn.",
  noOpenChange: "There is no open change to this phase.",
} as const

// "P1".
export const phaseCode = ({ number }: Pick<Phase, "number">) => `P${number}`

const stateOf = (phases: readonly OpenedPhase[], workbook: Workbook) =>
  phases.find((phase) => phase.workbook === workbook)?.state

export const isLast = (track: ServiceTrack, workbook: Workbook) =>
  routes[track].phases.at(-1)?.workbook === workbook

// Why a change to a phase may not be asked for now. Undefined when it may.
export function changeRefusal(
  project: Project,
  workbook: Workbook
): string | undefined {
  const { track, phases, openChanges, approvals } = project

  if (
    phases.some(
      (phase) => phase.state === "approved" && isLast(track, phase.workbook)
    )
  ) {
    return changeMessages.finalApproval
  }

  if (openChanges.some((change) => change.workbook === workbook)) {
    return changeMessages.requestedAlready
  }

  if (stateOf(phases, workbook) === "approved") {
    return approvals.some((approval) => approval.workbook === workbook)
      ? undefined
      : changeMessages.neverSubmitted
  }

  return isSkipped(project, workbook)
    ? refusals.phaseSkipped
    : changeMessages.notApproved
}

// What else in the project stops a phase from being submitted, or from being
// approved: an earlier phase that is not approved, a mark on it that nobody
// answered, and for the last phase of the route any request that waits and any mark on
// another phase that is not closed. An earlier phase that is left out does not count
// (lib/phase-road.ts), but one on the road that has not opened does.
//
// Each says where it is settled: on the page of the phase it names, on this one's own list
// of data that changed, or on the page Closing fee.
export type Hold = {
  why: string
  at:
    | { on: "phase" | "request" | "marks"; workbook: Workbook }
    | { on: "closingFee" }
}

export const heldBy = (...of: Parameters<typeof holdsOn>): string[] =>
  holdsOn(...of).map(({ why }) => why)

export function holdsOn(
  project: Project & {
    openMarks: readonly OpenMark[]
    closingFeeOwed?: boolean
  },
  workbook: Workbook,
  step: "submit" | "approve"
): Hold[] {
  const {
    track,
    phases,
    openChanges,
    openMarks,
    closingFeeOwed = false,
  } = project

  const route = routes[track].phases
  const road = roadOf(project)

  const earlier = route.slice(
    0,
    route.findIndex((phase) => phase.workbook === workbook)
  )

  const open = earlier
    .filter((phase) => {
      const state = stateOf(phases, phase.workbook)

      return state === undefined || state === "skipped"
        ? road.includes(phase)
        : state !== "approved"
    })
    .map((phase): Hold => ({
      why: openChanges.some(
        (change) =>
          change.workbook === phase.workbook && change.status === "approved"
      )
        ? `${phaseCode(phase)} is open for a change. It must be approved again first.`
        : `${phaseCode(phase)} is not approved yet.`,
      at: { on: "phase", workbook: phase.workbook },
    }))

  const waiting =
    step === "approve" && isLast(track, workbook)
      ? route
          .filter((phase) =>
            openChanges.some(
              (change) =>
                change.workbook === phase.workbook &&
                change.status === "requested"
            )
          )
          .map((phase): Hold => ({
            why: `Decide the change request for ${phaseCode(phase)} first.`,
            at: { on: "request", workbook: phase.workbook },
          }))
      : []

  const unanswered = route
    .filter((phase) =>
      openMarks.some(
        (mark) =>
          mark.workbook === workbook &&
          mark.changedIn === phase.workbook &&
          !mark.isAnswered
      )
    )
    .map((phase): Hold => ({
      why: `Data from ${phaseCode(phase)} changed. Say what you checked first.`,
      at: { on: "marks", workbook },
    }))

  // The last phase writes the thesis from the others, so nothing stays unsettled.
  const unsettled = isLast(track, workbook)
    ? earlier
        .filter((phase) =>
          openMarks.some((mark) => mark.workbook === phase.workbook)
        )
        .map((phase): Hold => ({
          why: `${phaseCode(phase)} used data that changed. Settle it first.`,
          at: { on: "marks", workbook: phase.workbook },
        }))
    : []

  const closingFee =
    step === "approve" && isLast(track, workbook) && closingFeeOwed
      ? [
          {
            why: changeMessages.closingFeeOwed,
            at: { on: "closingFee" },
          } as const,
        ]
      : []

  return [...open, ...waiting, ...unanswered, ...unsettled, ...closingFee]
}

// Why a thesis-only pass cannot skip the phases between this one and the last now. One that is open for a change comes
// first, whatever its state: its request would never be completed.
export function skipRefusal(
  {
    track,
    phases,
    openChanges,
  }: Pick<Project, "track" | "phases" | "openChanges">,
  workbook: Workbook
): string | undefined {
  const later = phasesBetween(track, workbook)

  const changing = later.find((phase) =>
    openChanges.some(
      (change) =>
        change.workbook === phase.workbook && change.status === "approved"
    )
  )

  if (changing) {
    return `${phaseCode(changing)} is open for a change. Put its approved version back first.`
  }

  const waiting = later.find(
    (phase) => stateOf(phases, phase.workbook) === "in_review"
  )

  return (
    waiting &&
    `${phaseCode(waiting)} waits for your review. Send it back first.`
  )
}
