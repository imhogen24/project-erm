import type { readLimits } from "@/server/limits/read-limits"
import type { listReviews } from "@/server/phases/read-reviews"

// What the server reads for the screens people work in, by name for their components.
export type {
  DecidedReview,
  WaitingChange,
  WaitingMark,
  WaitingReview,
} from "@/server/phases/read-reviews"

export type { Team, TeamSupervisor } from "@/server/projects/read-team"

export type ProjectLimits = Awaited<ReturnType<typeof readLimits>>

export type Reviews = Awaited<ReturnType<typeof listReviews>>
