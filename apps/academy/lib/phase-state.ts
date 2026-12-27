import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { PhaseState, ReviewDecision } from "@/db/project-lists"
import { dayOf } from "@/lib/project-calendar"

export type { ReviewDecision }

// How a review may end but by a decision: put_back.
export type SupervisorsDecision = Exclude<ReviewDecision, "put_back">

// Where a phase stands, as people read it. "Sent back" is an open phase whose
// last review sent it back, and "Open for a change" one that was approved before.
export type ShownPhaseState =
  PhaseState | "not_open" | "sent_back" | "open_for_change"

export const phaseStateNames = {
  not_open: "Not open yet",
  open: "Open",
  open_for_change: "Open for a change",
  sent_back: "Sent back",
  in_review: "In review",
  approved: "Approved",
} as const satisfies Record<ShownPhaseState, string>

export const reviewDecisionNames = {
  approved: "Approved",
  sent_back: "Sent back",
} as const satisfies Record<SupervisorsDecision, string>

// "Version 1 put back", for a change that ended so, and for the review it ended.
export const putBackName = (version: number) => `Version ${version} put back`

export const shownState = (
  state: PhaseState | undefined,
  // The last submission, if there is one.
  last?: { decision: ReviewDecision | null; submittedAt: Date },
  // When the change it is open for was approved. A submission from before that
  // was for the work that was replaced.
  reopenedAt?: Date | null
): ShownPhaseState => {
  if (state === undefined) {
    return "not_open"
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

// Where the work of a screen stands, as its PDF says it. A phase that has not opened
// gives no PDF. A new state fails the type check here until it has its words.
const printedStates: Record<
  Exclude<ShownPhaseState, "not_open">,
  (version: number) => string
> = {
  open: () => "Draft",
  open_for_change: () => "Draft",
  sent_back: () => "Draft",
  in_review: () => "In review",
  approved: (version) => `Approved, version ${version}`,
}

export const printedState = (
  state: Exclude<ShownPhaseState, "not_open">,
  version: number
) => printedStates[state](version)

// "Version 1, approved 11 Jan 2027", for work as it was in an earlier version.
export const earlierVersionName = ({
  number,
  approvedAt,
}: {
  number: number
  approvedAt: Date
}) => `Version ${number}, approved ${shownDay(dayOf(approvedAt))}`
