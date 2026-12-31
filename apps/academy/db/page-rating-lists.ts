// The three answers to "Was this page helpful?", in the order they stand on the page.
// Screens and the database read the same list, so this file has no database code.
export const pageAnswers = ["helpful", "partly_helpful", "unhelpful"] as const

export type PageAnswer = (typeof pageAnswers)[number]
