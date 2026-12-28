import type { PlanDecision } from "@/db/test-plan-lists"
import type { Phase } from "@/lib/project-routes"

// Where the test plan of P6.1 stands with the supervisor, as pure functions of its
// content and its reviews. The page shows what they say, and the server asks them again
// inside every change. Nothing here is stored.

export type TestPlanState =
  "not_asked" | "waiting" | "changes" | "approved" | "changed"

// The check on the phase page that must pass before a team may ask.
export const PLAN_COMPLETE = "CHK-01"

export const testPlanNames = {
  not_asked: "Not approved yet",
  waiting: "Waits for the supervisor",
  changes: "Changes asked",
  approved: "Approved",
  changed: "Changed after approval",
} as const satisfies Record<TestPlanState, string>

// What the check of the phase says is missing.
export const testPlanProblems = {
  not_asked: "Ask your supervisor to approve the test plan.",
  waiting: "The test plan waits for the supervisor.",
  changes: "The supervisor asked for changes to the test plan.",
  changed:
    "The test plan changed after it was approved. Ask for approval again.",
} as const satisfies Record<Exclude<TestPlanState, "approved">, string>

export const planMessages = {
  waitingAlready: "The test plan already waits for the supervisor.",
  approvedAlready: "The test plan is already approved.",
  unfinished: (wrong: number) =>
    `Finish the plan first. ${
      wrong === 1
        ? "1 answer is missing or wrong."
        : `${wrong} answers are missing or wrong.`
    }`,
  changedMeanwhile: "The plan changed. Reload the page.",
  notWaiting: "The test plan does not wait for a decision.",
  ownRequest: "You cannot decide your own request.",
} as const

// One request for approval, and what was decided about it.
export type PlanReview = {
  // Counted for each plan. The highest that was decided is the last decision.
  number: number
  contentHash: string
  decision: PlanDecision | null
  comment: string | null
  // Another request or decision took its place, or an edit took it back.
  replacedAt: Date | null
}

export type ReviewedPlan<Row extends PlanReview = PlanReview> = {
  state: TestPlanState
  // The request or the decision that counts, for who and when.
  row?: Row
}

const stateOf = { approved: "approved", changes: "changes" } as const

// The table of docs/ACADEMY_STUDIOS/_.md, "Approving a test plan". A request and an
// approval count only for the content they were given for, so typing the old values back
// makes an approval count again. Of several decisions about one content the latest wins.
// A request for changes stays, whatever is edited, until the plan is decided again.
export function planReviewOf<Row extends PlanReview>(
  hash: string | undefined,
  reviews: readonly Row[]
): ReviewedPlan<Row> {
  if (hash === undefined) {
    return { state: "not_asked" }
  }

  const waiting = reviews.find(
    ({ decision, replacedAt }) => decision === null && replacedAt === null
  )

  if (waiting?.contentHash === hash) {
    return { state: "waiting", row: waiting }
  }

  const decided = reviews
    .filter(({ decision }) => decision !== null)
    .toSorted((one, other) => other.number - one.number)

  const about = decided.find(({ contentHash }) => contentHash === hash)

  if (about) {
    return { state: stateOf[about.decision!], row: about }
  }

  const [last] = decided

  if (!last) {
    return { state: "not_asked" }
  }

  return {
    state: last.decision === "changes" ? "changes" : "changed",
    row: last,
  }
}

// The box Test plan above the sheet of P6.1, as somebody sees it.
export type TestPlanBox = {
  state: TestPlanState
  // Who asked, while it waits, or decided, and when.
  by?: string
  at?: Date
  comment?: string
  // The content the page shows, which a decision is sent with.
  hash?: string
  // Whether nothing in it is missing or wrong.
  isComplete: boolean
  may: { ask: boolean; decide: boolean }
}

// A plan that waits for approval inside its open phase, as /reviews lists it.
export type WaitingPlan = {
  id: string
  project: { id: string; name: string; code: string }
  phase: Phase
  askedAt: Date
  askedBy: string
  // How long it has waited, such as "2 working days".
  waited: string
}

// Where the keyboard goes on once a button of the box is gone.
export const TEST_PLAN_ID = "test-plan"
