import type { JsonObject } from "@imhogen/engine/db/schema"
import { isWaiting } from "@imhogen/engine/fields/kept-ids"

import { allProblems, tableOf, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { PRE_TRIAL, PROOF_AND_BOUNDARY, RIG_AND_BOM } from "@/lib/tool-id"

import { allCalibratedOn, instrumentsIn } from "../instrument-picks"
import { rowStates, type RegisterTable, type RowState } from "../settled-tables"
import { inspections, NAMED_DOMAINS } from "./pre-trial-tables"
import { criteria } from "./proof-tables"
import { architecture, parts } from "./rig-tables"

// Whether the team may switch its rig on and run the trials: pure functions of the saved
// answers of P7.1 to P7.3. P7.3 shows it, and the trial results are locked by it.

export const TRIALS_CLEARED = "Cleared for trials"

export const TRIALS_ON_HOLD = "Hold trial execution"

type Payload = JsonObject | undefined

// An inspection is settled when it is cleared: complete, on Pass, and each of its
// instruments calibrated that day. `copied` is what the screen copies from the second phase.
export function inspectionStates(
  payload: Payload,
  copied?: Payload
): RowState[] {
  const register = instrumentsIn(payload, copied)
  const rows = tableOf(payload, inspections.field.key)

  return rowStates(inspections, payload).map((state, index) => ({
    ...state,
    isSettled:
      state.isSettled && allCalibratedOn(rows[index]!, "inspectedOn", register),
  }))
}

// "6 of 6", never out of fewer than there must be, so that a short list explains itself.
export const clearedText = (states: readonly RowState[]) =>
  `${states.filter(({ isSettled }) => isSettled).length} of ${Math.max(states.length, inspections.least)}`

// A row added on the page has no ID before it is saved.
const NEW_ROW = "the new row"

// What holds a table back: too few complete rows, then the rows that are not settled. While
// nothing is complete, the first says it all.
export function unsettledProblem(
  { least, plural }: Pick<RegisterTable, "least" | "plural">,
  states: readonly RowState[],
  says: string
): { problem?: string } {
  const finished = states.filter(({ isFinished }) => isFinished).length

  return allProblems(
    finished < least
      ? { problem: `Only ${finished} of ${least} ${plural} are complete.` }
      : {},
    finished === 0
      ? {}
      : namedProblem(
          says,
          states.flatMap(({ id, isSettled }) =>
            isSettled ? [] : [isWaiting(id) ? NEW_ROW : id]
          )
        )
  )
}

// What holds the inspections back: also each named domain that none is about.
export function inspectionProblem(payload: Payload, copied?: Payload) {
  const states = inspectionStates(payload, copied)

  const inspected = new Set(
    tableOf(payload, inspections.field.key).map(({ domain }) => domain)
  )

  return allProblems(
    unsettledProblem(inspections, states, "Not cleared"),
    states.some(({ isFinished }) => isFinished)
      ? namedProblem(
          "No inspection for",
          NAMED_DOMAINS.filter((domain) => !inspected.has(domain))
        )
      : {}
  )
}

export type TrialClearance = {
  isCleared: boolean
  // Everything that is missing, in words. Left out once the trials are cleared.
  missing?: string
}

export function trialClearance(records: GateWork["records"]): TrialClearance {
  const rig = records[RIG_AND_BOM]

  const { problem } = allProblems(
    // Locked first, so nobody sets a target after seeing the result.
    unsettledProblem(
      criteria,
      rowStates(criteria, records[PROOF_AND_BOUNDARY], records),
      "Not locked"
    ),
    unsettledProblem(
      architecture,
      rowStates(architecture, rig, records),
      "Not ready"
    ),
    unsettledProblem(parts, rowStates(parts, rig, records), "Not procured"),
    inspectionProblem(records[PRE_TRIAL])
  )

  return problem === undefined
    ? { isCleared: true }
    : { isCleared: false, missing: problem }
}
