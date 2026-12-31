import { z } from "zod"

import { pageAnswers, type PageAnswer } from "@/db/page-rating-lists"
import { QUESTIONS_PATH } from "@/lib/website-theme"

// "Was this page helpful?", at the end of a page of the website, in the words of IMHOGEN's
// document.
export const answerNames: Record<PageAnswer, string> = {
  helpful: "Helpful",
  partly_helpful: "Partly helpful",
  unhelpful: "Unhelpful",
}

export const answerChoices = pageAnswers.map((answer) => ({
  answer,
  name: answerNames[answer],
}))

// The place of the question on its page.
export const RATING_ID = "helpful"

// What the form may say: one of the three answers, about a page that asks.
export const pageRating = z.object({
  page: z.enum([QUESTIONS_PATH]),
  answer: z.enum(pageAnswers),
})

export type PageRating = z.infer<typeof pageRating>

export type RatingState = "asked" | "thanked" | "too_many" | "failed"

export type RatingCount = {
  answer: PageAnswer
  last30Days: number
  inAll: number
}
