import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { PhaseState, ReviewDecision } from "@/db/project-lists"
import { dayOf } from "@/lib/project-calendar"
import { THESIS_ONLY } from "@/lib/phase-results"

export type { ReviewDecision }

// How a review may end but by a decision: put_back.
export type SupervisorsDecision = Exclude<ReviewDecision, "put_back">

// Where a phase stands, as people read it. "Sent back" is an open phase whose
// last review sent it back, "Open for a change" one that was approved before, and
// "Approved, thesis only" one approved with a thesis-only pass.
export type ShownPhaseState =
  | PhaseState
  | "not_open"
  | "sent_back"
  | "open_for_change"
  | "approved_thesis_only"

export const phaseStateNames = {
  not_open: "Not open yet",
  open: "Open",
  open_for_change: "Open for a change",
  sent_back: "Sent back",
  in_review: "In review",
  approved: "Approved",
  approved_thesis_only: "Approved, thesis only",
  skipped: "Skipped",
} as const satisfies Record<ShownPhaseState, string>

// Whether a phase is approved, whichever way.
export const isApproved = (state: ShownPhaseState) =>
  state === "approved" || state === "approved_thesis_only"

export const reviewDecisionNames = {
  approved: "Approved",
  sent_back: "Sent back",
} as const satisfies Record<SupervisorsDecision, string>

// "Thesis only" for an approval that opened nothing else.
export const decisionName = (
  decision: SupervisorsDecision,
  isThesisOnly: boolean
) => (isThesisOnly ? THESIS_ONLY : reviewDecisionNames[decision])

// "Version 1 put back", for a change that ended so, and for the review it ended.
export const putBackName = (version: number) => `Version ${version} put back`

export const shownState = (
  state: PhaseState | undefined,
  {
    last,
    reopenedAt,
    isLeftOut,
    isThesisOnly,
  }: {
    // The last submission, if there is one.
    last?: { decision: ReviewDecision | null; submittedAt: Date }
    // When the change it is open for was approved. A submission from before that
    // was for the work that was replaced.
    reopenedAt?: Date | null
    // Whether a thesis-only pass of an earlier phase skips it (isSkipped).
    isLeftOut: boolean
    // Whether its approval in force is a thesis-only pass.
    isThesisOnly: boolean
  }
): ShownPhaseState => {
  // One that was skipped and is on the road again waits for the one before it.
  if (state === undefined || state === "skipped") {
    return isLeftOut ? "skipped" : "not_open"
  }

  if (state === "approved" && isThesisOnly) {
    return "approved_thesis_only"
  }

  if (state !== "open") {
    return state
  }

  if (
    last?.decision === "sent_back" &&
    (!reopenedAt || last.submittedAt >= reopenedAt)
  ) {
    return "sent_back"
  }

  return reopenedAt ? "open_for_change" : "open"
}

// "Version 2", for a phase that was changed after it was approved. The first
// version needs no name.
export const versionName = (version: number) =>
  version > 1 ? `Version ${version}` : undefined

// Where the work of a screen stands, as its PDF says it. A new state fails the type
// check here until it has its words.
const printedStates: Record<ShownPhaseState, (version: number) => string> = {
  // A phase that never opened gives no PDF. One that was skipped, and is on the road
  // again but waits for the one before it, does: what it held is still read.
  not_open: () => phaseStateNames.not_open,
  open: () => "Draft",
  open_for_change: () => "Draft",
  sent_back: () => "Draft",
  in_review: () => "In review",
  approved: (version) => `${phaseStateNames.approved}, version ${version}`,
  approved_thesis_only: (version) =>
    `${phaseStateNames.approved_thesis_only}, version ${version}`,
  skipped: () => phaseStateNames.skipped,
}

export const printedState = (state: ShownPhaseState, version: number) =>
  printedStates[state](version)

// "Version 1, approved 11 Jan 2027", for work as it was in an earlier version, and
// "thesis only" after it when its approval was a thesis-only pass.
export const earlierVersionName = ({
  number,
  approvedAt,
  isThesisOnly,
}: {
  number: number
  approvedAt: Date
  isThesisOnly: boolean
}) =>
  [
    `Version ${number}`,
    `approved ${shownDay(dayOf(approvedAt))}`,
    ...(isThesisOnly ? [THESIS_ONLY.toLowerCase()] : []),
  ].join(", ")
