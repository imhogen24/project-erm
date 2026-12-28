import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { testPlanProblems } from "@/lib/test-plan"
import { PRE_TEST } from "@/lib/tool-id"

import { allCalibratedOn, instrumentsIn } from "../instrument-picks"
import { rowStates, YES } from "../settled-tables"
import { checks } from "./pre-test-tables"

// Whether the team may test: pure functions of the saved answers of P6.2 and of where the
// plan stands with the supervisor. P6.2 shows it, CHK-03 asks it, and P6.3 takes no
// answer while it says no.

export const TESTING_CLEARED = "Cleared for testing"

export const TESTING_ON_HOLD = "Hold test execution"

type Payload = JsonObject | undefined

export type CheckState = {
  id: string
  // Every cell that must be filled in is.
  isFinished: boolean
  isCleared: boolean
}

export function checkStates(payload: Payload, copied?: Payload): CheckState[] {
  const register = instrumentsIn(payload, copied)
  const states = rowStates(checks, payload)

  return tableOf(payload, checks.field.key).map((row, index) => {
    const { id, isFinished } = states[index]!

    return {
      id,
      isFinished,
      isCleared:
        isFinished &&
        row.cleared === YES &&
        allCalibratedOn(row, "checkedOn", register),
    }
  })
}

// "4 of 5", never out of fewer than there must be, so that a short list explains itself.
export const clearedText = (states: readonly CheckState[]) =>
  `${states.filter(({ isCleared }) => isCleared).length} of ${Math.max(states.length, checks.least)}`

export type TestingClearance = {
  isCleared: boolean
  // The first thing that is missing, in words. Left out once testing is cleared.
  missing?: string
}

export function testingClearance({
  records,
  testPlan = "not_asked",
}: Pick<GateWork, "records" | "testPlan">): TestingClearance {
  if (testPlan !== "approved") {
    return { isCleared: false, missing: testPlanProblems[testPlan] }
  }

  const states = checkStates(records[PRE_TEST])
  const finished = states.filter(({ isFinished }) => isFinished).length

  if (finished < checks.least) {
    return {
      isCleared: false,
      missing: `Only ${finished} of ${checks.least} ${checks.plural} are complete.`,
    }
  }

  const { problem } = namedProblem(
    "Not cleared",
    states.flatMap(({ id, isCleared }) => (isCleared ? [] : [id]))
  )

  return problem === undefined
    ? { isCleared: true }
    : { isCleared: false, missing: problem }
}
