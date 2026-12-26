import type { PhaseState } from "@/db/project-lists"

// The mark on a later phase that used data which changed, as pure functions. The page
// shows what they say, and the server asks them again inside every change.

export type MarkStatus = "to_check" | "checked" | "waiting" | "closed"

export const markStatusNames = {
  to_check: "To check",
  checked: "Checked",
  waiting: "Waiting for the supervisor",
  closed: "Closed",
} as const satisfies Record<MarkStatus, string>

// Approving its phase closes a mark, so a phase that is approved with an answered one
// was approved before the mark was made: the supervisor has not agreed yet.
export function markStatus(
  { answeredAt, closedAt }: { answeredAt: Date | null; closedAt: Date | null },
  phase: PhaseState
): MarkStatus {
  if (closedAt) {
    return "closed"
  }

  if (!answeredAt) {
    return "to_check"
  }

  return phase === "approved" ? "waiting" : "checked"
}

export const markMessages = {
  answeredAlready: "This was already answered.",
  settledAlready: "This was already settled.",
  // The supervisor decides an open phase, or one in review, as a whole.
  notApproved: "This phase is not approved. Its review settles this.",
} as const
