import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { tableOf, type GateWork } from "@/lib/gate"
import { isRowStarted } from "@/lib/started-rows"
import { PRE_TRIAL } from "@/lib/tool-id"

import {
  instrumentPick,
  instrumentsIn,
  notCalibrated,
  uncalibratedOn,
} from "../instrument-picks"
import {
  CLEARED,
  HOLD,
  inspections,
  wrongInInspection,
} from "./pre-trial-tables"
import {
  clearedText,
  inspectionStates,
  trialClearance,
  TRIALS_CLEARED,
  TRIALS_ON_HOLD,
} from "./trial-clearance"

// What the app works out on P7.3 and what is wrong in it, as it is typed. None of it is
// stored.

const NOTHING = "-"

export function preTrialValues(
  payload: JsonObject,
  { records }: Pick<GateWork, "records">
): JsonObject {
  const states = inspectionStates(payload, records[PRE_TRIAL])

  const { isCleared, missing } = trialClearance({
    ...records,
    // As it is typed, with the instruments it holds.
    [PRE_TRIAL]: { ...records[PRE_TRIAL], ...payload },
  })

  return {
    [inspections.field.key]: tableOf(payload, inspections.field.key).map(
      (row, index) => ({
        ...row,
        // Nothing is said of a row nobody has written in.
        gateAction: states[index]!.isSettled
          ? CLEARED
          : isRowStarted(inspections.field, row)
            ? HOLD
            : NOTHING,
      })
    ),
    [inspections.count.key]: clearedText(states),
    trials: isCleared ? TRIALS_CLEARED : `${TRIALS_ON_HOLD}. ${missing}`,
  }
}

export function preTrialProblems(
  payload: JsonObject,
  { records }: Pick<GateWork, "records">
): FieldError[] {
  const register = instrumentsIn(payload, records[PRE_TRIAL])

  return tableOf(payload, inspections.field.key).flatMap((each, row) => {
    const ids = uncalibratedOn(each, "inspectedOn", register)

    const wrong =
      ids.length > 0
        ? { column: instrumentPick.key, message: notCalibrated(ids) }
        : wrongInInspection(each)

    return wrong ? [{ field: inspections.field.key, row, ...wrong }] : []
  })
}
