import { z } from "zod"

import { feedbackSources, type FeedbackSource } from "@/db/thesis-lists"
import { requiredText } from "@/lib/account-details"
import { dayField } from "@/lib/project-fields"
import { teamRoles } from "@/lib/role-names"

// The points of defence feedback and what is typed about the thesis, as pure functions
// and as checks that the browser and the server share.

export { feedbackSources }

export type FeedbackStatus = "open" | "answered" | "asked_again" | "closed"

export const feedbackStatusNames = {
  open: "Open",
  answered: "Answered",
  asked_again: "Asked again",
  closed: "Closed",
} as const satisfies Record<FeedbackStatus, string>

export const feedbackSourceNames = {
  supervisor: "Supervisor",
  panel: "Defence panel",
} as const satisfies Record<FeedbackSource, string>

type Steps = {
  answeredAt: Date | null
  askedAgainAt: Date | null
  closedAt: Date | null
}

export function feedbackStatus({
  answeredAt,
  askedAgainAt,
  closedAt,
}: Steps): FeedbackStatus {
  if (closedAt) {
    return "closed"
  }

  if (askedAgainAt) {
    return "asked_again"
  }

  return answeredAt ? "answered" : "open"
}

// Whether the team owes an answer.
export const isUnanswered = (status: FeedbackStatus) =>
  status === "open" || status === "asked_again"

// FB-03.
export const feedbackId = (number: number) =>
  `FB-${String(number).padStart(2, "0")}`

// Those that are not closed first, then by ID.
export const inFeedbackOrder = <
  Point extends { number: number; status: FeedbackStatus },
>(
  points: readonly Point[]
): Point[] =>
  points.toSorted(
    (one, other) =>
      Number(one.status === "closed") - Number(other.status === "closed") ||
      one.number - other.number
  )

export const feedbackMessages = {
  closedAlready: "This feedback is already closed.",
  answeredAlready: "This was already answered.",
  // Asking again is about the answer the supervisor read.
  notThisAnswer: "The answer changed. Read it again first.",
} as const

// Who may have to answer a point: the student team.
export const ownerRoles = ["PL", ...teamRoles] as const

export type OwnerRole = (typeof ownerRoles)[number]

const TEXT_LENGTH = 2000

const ASK_AGAIN_LENGTH = 1000

const PICK_A_CHAPTER = "Pick at least one chapter."

const PICK_AN_OWNER = "Pick at least one owner."

const PICK_A_DAY = "Pick today or a later day."

// The dialogs with one text share a form, so what is typed is the reason in each.
export const revisionsFields = z.object({
  reason: requiredText("Say what needs changing.", TEXT_LENGTH),
})

export const answerFeedbackFields = z.object({
  reason: requiredText("Say what you changed.", TEXT_LENGTH),
})

export const askFeedbackAgainFields = z.object({
  reason: requiredText("Say what the team should look at.", ASK_AGAIN_LENGTH),
})

export type ReasonFields = z.input<typeof revisionsFields>

// `chapters` are the IDs of the screens that may be picked, and `today` the first day.
export const feedbackFields = ({
  chapters,
  today,
}: {
  chapters: readonly string[]
  today: string
}) =>
  z.object({
    comment: requiredText("Write what was said.", TEXT_LENGTH),
    saidBy: z.enum(feedbackSources, "Pick who said it."),
    chapters: z
      .array(
        z.string().refine((each) => chapters.includes(each), PICK_A_CHAPTER),
        PICK_A_CHAPTER
      )
      .min(1, PICK_A_CHAPTER),
    owners: z
      .array(z.enum(ownerRoles, PICK_AN_OWNER), PICK_AN_OWNER)
      .min(1, PICK_AN_OWNER),
    // Empty while there is none.
    targetDate: z
      .string(PICK_A_DAY)
      .refine(
        (day) =>
          day === "" || (dayField.safeParse(day).success && day >= today),
        PICK_A_DAY
      ),
  })

export type FeedbackFields = z.input<ReturnType<typeof feedbackFields>>
