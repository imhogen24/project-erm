// The lists behind the feedback people send about Academy itself. Defence feedback, which
// a thesis gets, is another thing (db/thesis-lists.ts). Screens and the database read the
// same lists, so this file has no database code.

export const appFeedbackRoles = [
  "student",
  "supervisor",
  "co_supervisor",
  "association_mentor",
  "department_contact",
  "association_contact",
] as const

export type AppFeedbackRole = (typeof appFeedbackRoles)[number]

export const appFeedbackParts = [
  "getting_started",
  "product_design",
  "process_design",
  "research",
] as const

export type AppFeedbackPart = (typeof appFeedbackParts)[number]

// In the order they can happen in one moment, which the history is read in.
export const appFeedbackActions = [
  "sent",
  "quote_allowed",
  "quote_taken_back",
  "reviewed",
  "published",
  "taken_off",
] as const

export type AppFeedbackAction = (typeof appFeedbackActions)[number]
