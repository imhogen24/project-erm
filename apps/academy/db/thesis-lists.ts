import type { Workbook } from "./workbook-list"

// The lists of values of the thesis's reviews and its feedback, which the browser
// uses too.

export const chapterDecisions = ["approved", "revisions"] as const

export type ChapterDecision = (typeof chapterDecisions)[number]

export const feedbackSources = ["supervisor", "panel"] as const

export type FeedbackSource = (typeof feedbackSources)[number]

// One thing a chapter takes from an earlier phase, such as a table it picked, with the
// hash of what it held.
export type UsedSource = { code: string; workbook: Workbook; hash: string }
