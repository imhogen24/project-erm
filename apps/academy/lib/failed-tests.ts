import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { CheckResult, FailedTest } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { dayOf } from "@/lib/project-calendar"

export type { FailedTest }

// The phases that test something the team built. A machine may still fail a test when
// the semester ends, and the team may then ask for a thesis-only pass: every safety
// check passed, every failure written down, and the phase's target date reached.
export const testPhases: readonly Workbook[] = ["02F", "04G"]

export const NOT_RUN = "Not run"

export const MUST_PASS = "Must pass"

export const failedTestMessages = {
  noPass: "This phase cannot get a thesis-only pass.",
  possibleFrom: (day: string) =>
    `A thesis-only pass is possible from ${shownDay(day)}.`,
  noDate:
    "A thesis-only pass is possible from the target date of this phase, which is not set yet.",
  allPass: "Every check passes now. Submit for review.",
  mustPass: (check: string) => `${check} must pass first.`,
  safety: (test: string) => `${test} is a safety test. It must pass first.`,
  explain: (test: string) => `Explain ${test} first.`,
  notReady: "This phase cannot be submitted yet.",
  didNotFail: "This test did not fail. Reload the page.",
} as const

// "TST-06 20-Hr Washdown & Hopper Seal".
export const testTitle = ({ id, name }: Pick<FailedTest, "id" | "name">) =>
  `${id} ${name}`

export const isExplained = ({ why, next }: FailedTest) => Boolean(why && next)

// "1 failed, 0 not run".
export function countOf(tests: readonly FailedTest[]): string {
  const notRun = tests.filter(({ found }) => found === undefined).length

  return `${tests.length - notRun} failed, ${notRun} not run`
}

export const allPass = (checks: readonly Pick<CheckResult, "problem">[]) =>
  checks.every(({ problem }) => problem === undefined)

// Why a phase cannot get a thesis-only pass as its work is, the date aside, or
// nothing.
export function passRefusal({
  listsTests,
  isFilledIn,
  checks,
  mayStillFail,
  tests,
}: {
  // Whether the workbook lists its failed tests.
  listsTests: boolean
  // Every screen is complete and every release row is Yes.
  isFilledIn: boolean
  checks: readonly Pick<CheckResult, "id" | "problem">[]
  // The IDs of the checks marked so in the gate.
  mayStillFail: readonly string[]
  tests: readonly FailedTest[]
}): string | undefined {
  if (!listsTests) {
    return failedTestMessages.noPass
  }

  if (allPass(checks)) {
    return failedTestMessages.allPass
  }

  const stopping = checks.find(
    ({ id, problem }) => problem !== undefined && !mayStillFail.includes(id)
  )

  if (stopping) {
    return failedTestMessages.mustPass(stopping.id)
  }

  // Also when the check over all tests may still fail.
  const unsafe = tests.find(({ kind }) => kind === "Safety")

  if (unsafe) {
    return failedTestMessages.safety(unsafe.id)
  }

  const unexplained = tests.find((test) => !isExplained(test))

  if (unexplained) {
    return failedTestMessages.explain(unexplained.id)
  }

  return isFilledIn && tests.length > 0
    ? undefined
    : failedTestMessages.notReady
}

// Whether the phase's target date in the agreed calendar has come. Days are read in
// UTC, which is Ghana's time.
export const isReached = (targetDate: string | undefined, now: Date) =>
  targetDate !== undefined && dayOf(now) >= targetDate

// Why it is too early to ask for one, or nothing.
export const dateRefusal = (
  targetDate: string | undefined,
  now: Date
): string | undefined => {
  if (isReached(targetDate, now)) {
    return undefined
  }

  return targetDate
    ? failedTestMessages.possibleFrom(targetDate)
    : failedTestMessages.noDate
}
