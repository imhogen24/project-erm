import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { calibrationOn } from "@/lib/calibration"
import { tableOf, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { testPlanProblems } from "@/lib/test-plan"
import { PRE_TEST } from "@/lib/tool-id"

import { rowStates, YES } from "../settled-tables"
import { textOf } from "./doe-tables"
import { checks, REGISTER } from "./pre-test-tables"

// Whether the team may test: pure functions of the saved answers of P6.2 and of where the
// plan stands with the supervisor. P6.2 shows it, CHK-03 asks it, and P6.3 takes no
// answer while it says no.

export const TESTING_CLEARED = "Cleared for testing"

export const TESTING_ON_HOLD = "Hold test execution"

type Payload = JsonObject | undefined

// The register of instruments a screen holds, by their IDs.
export type Register = ReadonlyMap<string, JsonObject>

// Somebody who only reads gets no answers before the first save, and then the instruments
// are only in what the screen copies from the second phase: `copied` is that.
export const instrumentsIn = (payload: Payload, copied?: Payload): Register =>
  new Map(
    tableOf(payload?.[REGISTER] === undefined ? copied : payload, REGISTER).map(
      (row) => [textOf(row, "id"), row]
    )
  )

const picked = z.string().catch("")

const picksIn = (row: JsonObject) => picksOf(picked.parse(row.instruments))

const day = z.iso.date()

// The picked instruments whose calibration did not hold on a day. One that is no longer in
// the register is not here: the list says that itself.
export const uncalibratedOn = (
  row: JsonObject,
  on: string,
  register: Register
): string[] =>
  picksIn(row).filter((id) => {
    const instrument = register.get(id)

    return (
      instrument !== undefined &&
      day.safeParse(row[on]).success &&
      calibrationOn(instrument, row[on]) !== "held"
    )
  })

// "INS-03 was not calibrated on this day."
export const notCalibrated = (ids: readonly string[]) =>
  `${ids.join(", ")} ${ids.length === 1 ? "was" : "were"} not calibrated on this day.`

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

    const holds = picksIn(row).every((instrument) => {
      const held = register.get(instrument)

      return held && calibrationOn(held, row.checkedOn) === "held"
    })

    return {
      id,
      isFinished,
      isCleared: isFinished && row.cleared === YES && holds,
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
