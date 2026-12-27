import type { ChapterDecision, UsedSource } from "@/db/thesis-lists"
import type { Workbook } from "@/db/workbook-list"

// Where a chapter of the thesis stands and what the supervisor said of it, as pure
// functions of its content and its hand-overs. The page shows what they say, and the
// server asks them again inside every change. Nothing here is stored.

export type ChapterStatus = "left_out" | "not_started" | "drafting" | "ready"

export type SupervisorReview = "waiting" | "revisions" | "approved" | "changed"

export const chapterStatusNames = {
  left_out: "Left out",
  not_started: "Not started",
  drafting: "Drafting",
  ready: "Ready",
} as const satisfies Record<ChapterStatus, string>

export const supervisorReviewNames = {
  waiting: "Waiting for the supervisor",
  revisions: "Revisions needed",
  approved: "Approved",
  changed: "Changed since approved",
} as const satisfies Record<SupervisorReview, string>

export type ChapterContent = { hash: string; sources: UsedSource[] }

// One hand-over of a chapter, and what was decided about it.
export type HandOver = {
  // Counted for each chapter. The highest that was decided is the last decision.
  number: number
  contentHash: string
  sources: UsedSource[]
  handedOverBy: string
  handedOverAt: Date
  decision: ChapterDecision | null
  comment: string | null
  decidedBy: string | null
  decidedAt: Date | null
  // Another hand-over or decision took its place.
  replacedAt: Date | null
}

export type ReviewedChapter<Row extends HandOver = HandOver> = {
  status: ChapterStatus
  // Left out while there is nothing to say.
  review?: SupervisorReview
  // The hand-over or the decision that counts, for who and when.
  row?: Row
  // The supervisor's words, while they ask for revisions.
  comment?: string
  // The earlier phases that changed since the approval, in a part the chapter uses.
  changedIn: Workbook[]
}

const LIMITATIONS = "limitations:"

// The code of what the app adds about the limitations of one phase.
export const limitationCode = (workbook: Workbook) =>
  `${LIMITATIONS}${workbook}`

// The phases whose work a chapter used then and that reads differently now. A part the
// team picked or took off since is an edit of theirs. What the app adds itself has
// changed also when it came or went.
function changedPhases(
  then: readonly UsedSource[],
  now: readonly UsedSource[]
): Workbook[] {
  const isIn = (sources: readonly UsedSource[], { code, hash }: UsedSource) =>
    sources.find((each) => each.code === code)?.hash === hash

  const isPicked = (sources: readonly UsedSource[], { code }: UsedSource) =>
    code.startsWith(LIMITATIONS) || sources.some((each) => each.code === code)

  const changed = [
    ...now.filter((each) => !isIn(then, each) && isPicked(then, each)),
    ...then.filter((each) => !isIn(now, each) && isPicked(now, each)),
  ]

  return [...new Set(changed.map(({ workbook }) => workbook))].toSorted()
}

// The table of docs/ACADEMY_STUDIOS/_.md, "Reviewing a chapter". A hand-over and an
// approval count only for the content they were given for. A request for revisions
// stays, whatever is edited, until a hand-over counts, and is back when an edit takes
// that hand-over back. A later decision ends it.
export function reviewOf<Row extends HandOver>({
  isLeftOut = false,
  content,
  handOvers,
}: {
  isLeftOut?: boolean
  // None while nobody started the chapter.
  content?: ChapterContent
  handOvers: readonly Row[]
}): ReviewedChapter<Row> {
  if (isLeftOut) {
    return { status: "left_out", changedIn: [] }
  }

  if (!content) {
    return { status: "not_started", changedIn: [] }
  }

  const waiting = handOvers.find(
    ({ decision, replacedAt }) => decision === null && replacedAt === null
  )

  if (waiting?.contentHash === content.hash) {
    return { status: "ready", review: "waiting", row: waiting, changedIn: [] }
  }

  const last = handOvers
    .filter(({ decision }) => decision !== null)
    .toSorted((one, other) => other.number - one.number)[0]

  if (!last) {
    return { status: "drafting", changedIn: [] }
  }

  if (last.decision === "revisions") {
    return {
      status: "drafting",
      review: "revisions",
      row: last,
      comment: last.comment ?? undefined,
      changedIn: [],
    }
  }

  return last.contentHash === content.hash
    ? { status: "ready", review: "approved", row: last, changedIn: [] }
    : {
        status: "drafting",
        review: "changed",
        row: last,
        changedIn: changedPhases(last.sources, content.sources),
      }
}

// What the reviews and the feedback add up to. A chapter that is left out counts in no
// number.
export function reviewTotals(
  chapters: readonly Pick<ReviewedChapter, "status" | "review">[],
  points: readonly { isClosed: boolean }[]
) {
  const needed = chapters.filter(({ status }) => status !== "left_out")
  const closed = points.filter(({ isClosed }) => isClosed).length

  return {
    chapters: needed.length,
    ready: needed.filter(({ status }) => status === "ready").length,
    approved: needed.filter(({ review }) => review === "approved").length,
    points: points.length,
    open: points.length - closed,
    closed,
  }
}

// "2 / 4", or "-" of nothing.
export const ofAll = (count: number, all: number) =>
  all === 0 ? "-" : `${count} / ${all}`

export const chapterMessages = {
  notStarted: "Start the chapter first.",
  unfinished: (wrong: number) =>
    `Finish the chapter first. ${
      wrong === 1
        ? "1 answer is missing or wrong."
        : `${wrong} answers are missing or wrong.`
    }`,
  waitingAlready: "This chapter is already waiting for the supervisor.",
  approvedAlready: "This chapter is already approved.",
  changedMeanwhile: "The team changed this chapter. Read it again first.",
  decidedAlready: "This chapter was already decided.",
  notReady: "This chapter is not ready for review.",
} as const
