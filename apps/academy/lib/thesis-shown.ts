import type { FeedbackSource } from "@/db/thesis-lists"
import type { Phase } from "@/lib/project-routes"
import type { FeedbackStatus, OwnerRole } from "@/lib/thesis-feedback"
import type { ChapterStatus, SupervisorReview } from "@/lib/thesis-review"

// What the pages show of the thesis's reviews and feedback, as the server reads it.

// Where a chapter's review stands, as a page shows it.
export type ShownReview = {
  status: ChapterStatus
  review?: SupervisorReview
  // Who handed it over or decided, and when.
  by?: string
  at?: Date
  comment?: string
  changedIn: Phase[]
}

export type ShownPoint = {
  id: string
  // FB-03.
  code: string
  number: number
  status: FeedbackStatus
  loggedAt: Date
  comment: string
  saidBy: FeedbackSource
  // CH-07.
  chapters: string[]
  owners: OwnerRole[]
  targetDate?: string
  isLate: boolean
  answer?: { text: string; by: string; at: Date }
  askedAgain?: { text: string; by: string; at: Date }
  closedAt?: Date
}

export type ChapterReviewBox = ShownReview & {
  // The content the page shows, which a decision is sent with.
  hash?: string
  // Whether nothing in it is missing or wrong.
  isComplete: boolean
  // Accepted drafted sections on this chapter. Stays even when edited or removed.
  draftedSections: number
  may: { hand: boolean; decide: boolean }
}

// A thesis with something that waits for the supervisor.
export type WaitingThesis = {
  project: { id: string; name: string; code: string }
  // CH-07.
  chapters: string[]
  // FB-03.
  answers: string[]
  // Since when the oldest of them waits.
  since: Date
}
