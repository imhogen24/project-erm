import type { PhaseState, ReviewDecision } from "@/db/project-lists"

export type { ReviewDecision }

// Where a phase stands, as people read it. "Sent back" is an open phase whose
// last review sent it back.
export type ShownPhaseState = PhaseState | "not_open" | "sent_back"

export const phaseStateNames = {
  not_open: "Not open yet",
  open: "Open",
  sent_back: "Sent back",
  in_review: "In review",
  approved: "Approved",
} as const satisfies Record<ShownPhaseState, string>

export const reviewDecisionNames = {
  approved: "Approved",
  sent_back: "Sent back",
} as const satisfies Record<ReviewDecision, string>

export const shownState = (
  state: PhaseState | undefined,
  lastDecision: ReviewDecision | null | undefined
): ShownPhaseState => {
  if (state === undefined) {
    return "not_open"
  }

  return state === "open" && lastDecision === "sent_back" ? "sent_back" : state
}
