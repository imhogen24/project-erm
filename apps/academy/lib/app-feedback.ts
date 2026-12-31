import { z } from "zod"

import {
  appFeedbackParts,
  appFeedbackRoles,
  type AppFeedbackAction,
  type AppFeedbackPart,
  type AppFeedbackRole,
} from "@/db/app-feedback-lists"
import type { ServiceTrack } from "@/db/schema"

// What people say about Academy itself, on the pages Feedback and Received feedback. The
// form checks it in the browser, and the server checks it again. Defence feedback is
// another thing (lib/thesis-feedback.ts). This file has no database code.

export { appFeedbackParts }

export type { AppFeedbackPart, AppFeedbackRole }

export const GIVE_FEEDBACK_PATH = "/feedback/give"

export const RECEIVED_FEEDBACK_PATH = "/feedback/received"

export const receivedFeedbackPath = (id: string) =>
  `${RECEIVED_FEEDBACK_PATH}/${id}`

// Opens the screenshot for the writer and IMHOGEN's staff.
export const screenshotPath = (id: string) => `/api/feedback/${id}/screenshot`

export const FEEDBACK_STATE_ID = "feedback-state"

export const feedbackRoleNames: Record<AppFeedbackRole, string> = {
  student: "Student",
  supervisor: "Supervisor",
  co_supervisor: "Co-supervisor",
  association_mentor: "Association mentor",
  department_contact: "Department contact",
  association_contact: "Association contact",
}

export const isContactRole = (role: string) =>
  role === "department_contact" || role === "association_contact"

export const feedbackPartNames: Record<AppFeedbackPart, string> = {
  getting_started: "Getting started",
  product_design: "Product design",
  process_design: "Process design",
  research: "Research",
}

const partsOfTracks: Record<ServiceTrack, AppFeedbackPart> = {
  "AC-PD": "product_design",
  "AC-PR-A": "process_design",
  "AC-PR-B": "process_design",
  "AC-RD": "research",
}

// The part of Academy a project on this route is in.
export const partOfTrack = (track: ServiceTrack) => partsOfTracks[track]

export const RATING_STATEMENT = "Academy helps me do my work well"

export const ratings = [
  { value: 5, words: "Strongly agree" },
  { value: 4, words: "Mildly agree" },
  { value: 3, words: "Neither agree nor disagree" },
  { value: 2, words: "Mildly disagree" },
  { value: 1, words: "Strongly disagree" },
] as const

// "4 Mildly agree".
export const ratingText = (rating: number) =>
  [rating, ratings.find(({ value }) => value === rating)?.words].join(" ")

// The mean to one decimal, where a half goes up. Worked out in whole numbers, as 4.25 has
// no exact neighbour in a computer's fractions. "-" when there is none.
export const averageText = ({ sum, count }: { sum: number; count: number }) =>
  count === 0
    ? "-"
    : (Math.floor((sum * 20 + count) / (count * 2)) / 10).toFixed(1)

export const FEEDBACK_A_DAY = 5

export const TEXT_LENGTH = 2000

export const feedbackMessages = {
  role: "Choose your role.",
  part: "Choose a part.",
  rating: "Choose a rating.",
  group: "Choose the department or association.",
  // The same for one that does not exist and one they have no such role on.
  project: "Choose one of the projects shown.",
  phase: "Choose one of the phases shown.",
  texts: "Write what works well or what needs to improve.",
  tooLong: `Use at most ${TEXT_LENGTH} characters.`,
  picture: "Use a PNG, JPEG or WebP picture of at most 16 MB.",
  upload: "The upload did not finish. Try again.",
  // A file that is not there, not theirs, of a project or used before.
  file: "Attach the picture again.",
  permission:
    "A quote needs what works well, and a project or a department or association.",
  tooMany: `You have sent ${FEEDBACK_A_DAY} today. Send more tomorrow.`,
}

// ---- The screenshot ----

export const SCREENSHOT_TYPES = ["image/png", "image/jpeg", "image/webp"]

export const SCREENSHOT_BYTES = 16 * 1_048_576

export const isScreenshotType = (type: string) =>
  SCREENSHOT_TYPES.includes(type)

// ---- What the form sends ----

// As it is stored: no space around it, and one sign for the end of a line.
const longText = z
  .string()
  .transform((typed) =>
    typed.replaceAll("\0", "").replaceAll(/\r\n?/g, "\n").toWellFormed().trim()
  )
  .pipe(z.string().max(TEXT_LENGTH, feedbackMessages.tooLong))

const orNone = <Schema extends z.ZodType>(schema: Schema) =>
  z.union([z.literal("").transform(() => null), schema])

// So everything that is wrong is said at once, also while another answer is missing.
const always = () => true

// One that is too long is left out by then, and is no empty one.
const hasText = (answers: { worksWell: string; toImprove: string }) =>
  answers.worksWell !== "" || answers.toImprove !== ""

export const feedbackFields = z
  .object({
    role: z.string().pipe(z.enum(appFeedbackRoles, feedbackMessages.role)),
    // Empty for "No project".
    projectId: orNone(z.uuid(feedbackMessages.project)),
    groupId: orNone(z.uuid(feedbackMessages.group)),
    part: z.string().pipe(z.enum(appFeedbackParts, feedbackMessages.part)),
    // The workbook of a phase, empty for none.
    phase: z.string().transform((phase) => phase || null),
    rating: z
      .string()
      .pipe(z.enum(["1", "2", "3", "4", "5"], feedbackMessages.rating))
      .transform(Number),
    worksWell: longText,
    toImprove: longText,
    fileId: orNone(z.uuid(feedbackMessages.file)),
    allowsQuote: z.boolean(),
  })
  .refine(({ role, groupId }) => !isContactRole(role) || groupId !== null, {
    path: ["groupId"],
    message: feedbackMessages.group,
    when: always,
  })
  // Both are marked, as either of them puts it right.
  .refine(hasText, {
    path: ["worksWell"],
    message: feedbackMessages.texts,
    when: always,
  })
  .refine(hasText, {
    path: ["toImprove"],
    message: feedbackMessages.texts,
    when: always,
  })

// As the form holds it.
export type FeedbackForm = {
  role: string
  projectId: string
  groupId: string
  part: string
  phase: string
  rating: string
  worksWell: string
  toImprove: string
  fileId: string
  allowsQuote: boolean
}

export type FeedbackAnswers = z.output<typeof feedbackFields>

// Whether there is something to quote and somebody could check the role behind it.
export const couldBeQuote = ({
  worksWell,
  projectId,
  groupId,
}: {
  worksWell: string
  projectId: string | null
  groupId: string | null
}) => worksWell.trim() !== "" && Boolean(projectId || groupId)

// What a person may choose, read from the database for them alone.
export type FeedbackChoices = {
  roles: {
    role: AppFeedbackRole
    projects: {
      id: string
      title: string
      code: string
      track: ServiceTrack
    }[]
    // For a contact only.
    groups: { id: string; name: string }[]
  }[]
}

// ---- Where a piece of feedback stands ----

export type AppFeedbackState = "new" | "reviewed" | "published"

export function appFeedbackState(
  {
    quote,
    reviewedAt,
  }: {
    quote: string | null
    reviewedAt: Date | null
  },
  // While quotes are off, no state speaks of one.
  hasQuotes: boolean
): AppFeedbackState {
  if (hasQuotes && quote !== null) {
    return "published"
  }

  return reviewedAt ? "reviewed" : "new"
}

export type QuoteState = "none" | "allowed" | "published"

export const quoteStateOf = ({
  quote,
  allowsQuote,
}: {
  quote: string | null
  allowsQuote: boolean
}): QuoteState =>
  quote === null ? (allowsQuote ? "allowed" : "none") : "published"

// ---- The filters of Received feedback ----

const all = { value: "all", label: "All" } as const

export const feedbackStateFilters = (hasQuotes: boolean) => [
  all,
  { value: "new", label: "New" } as const,
  { value: "reviewed", label: "Reviewed" } as const,
  ...(hasQuotes ? [{ value: "published", label: "Published" } as const] : []),
]

export const feedbackRoleFilters = [
  all,
  ...appFeedbackRoles.map((value) => ({
    value,
    label: feedbackRoleNames[value],
  })),
]

export const feedbackPartFilters = [
  all,
  ...appFeedbackParts.map((value) => ({
    value,
    label: feedbackPartNames[value],
  })),
]

export type FeedbackQuery = {
  search: string
  state: AppFeedbackState | "all"
  role: AppFeedbackRole | "all"
  part: AppFeedbackPart | "all"
}

type Asked = string | string[] | undefined

const first = (value: Asked) => (Array.isArray(value) ? value[0] : value) ?? ""

const chosenOf = <Value extends string>(
  filters: readonly { value: Value | "all" }[],
  asked: Asked
): Value | "all" =>
  filters.find(({ value }) => value === first(asked))?.value ?? "all"

// The search and the filters as the address has them. Unknown choices are All.
export const feedbackQuery = (
  asked: { q?: Asked; state?: Asked; role?: Asked; part?: Asked },
  hasQuotes: boolean
): FeedbackQuery => ({
  search: first(asked.q).replaceAll("\0", "").trim(),
  state: chosenOf(feedbackStateFilters(hasQuotes), asked.state),
  role: chosenOf(feedbackRoleFilters, asked.role),
  part: chosenOf(feedbackPartFilters, asked.part),
})

// "?q=phone&state=new&part=research", or nothing for the whole list.
export function receivedFeedbackAddress({
  search,
  state,
  role,
  part,
}: FeedbackQuery): string {
  const query = new URLSearchParams({
    ...(search.trim() !== "" && { q: search.trim() }),
    ...(state !== "all" && { state }),
    ...(role !== "all" && { role }),
    ...(part !== "all" && { part }),
  }).toString()

  return query === ""
    ? RECEIVED_FEEDBACK_PATH
    : `${RECEIVED_FEEDBACK_PATH}?${query}`
}

const FIRST_WORDS = 90

// The start of a text in one line, cut between two words.
export function firstWords(text: string): string {
  const line = text.replaceAll(/\s+/g, " ").trim()

  if (line.length <= FIRST_WORDS) {
    return line
  }

  const cut = line.slice(0, FIRST_WORDS + 1)
  const end = cut.lastIndexOf(" ")

  return `${(end > 0 ? cut.slice(0, end) : cut.slice(0, -1)).toWellFormed()}…`
}

// ---- What the screens show ----

// What both sides read of one piece of feedback.
export type ShownFeedback = {
  id: string
  rating: number
  role: AppFeedbackRole
  part: AppFeedbackPart
  worksWell: string
  toImprove: string
  sentAt: Date
  project?: { title: string; code: string }
  // "Mechanical, KNUST", for a contact.
  group?: string
  phase?: string
  screenshot?: string
}

export type OwnFeedback = ShownFeedback & {
  // Left out while quotes are off.
  quote?: { state: QuoteState; mayAllow: boolean; words?: string }
}

export type ListedFeedback = {
  id: string
  rating: number
  role: AppFeedbackRole
  part: AppFeedbackPart
  text: string
  sentAt: Date
  state: AppFeedbackState
}

export type FeedbackLine = {
  id: string
  action: AppFeedbackAction
  who: string
  createdAt: Date
  quote: string | null
}

export type OpenedFeedback = ShownFeedback & {
  writer: { name: string; email: string }
  state: AppFeedbackState
  history: FeedbackLine[]
  // Left out while quotes are off.
  quote?: {
    allowed: boolean
    words?: string
    // What stands beside it: as it was published, or as it would be now.
    beside: string
    // Why it cannot be published, while the writer allows it and it is not public.
    whyNot?: string
  }
}
