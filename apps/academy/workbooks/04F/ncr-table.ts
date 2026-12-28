import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateWork } from "@/lib/gate"
import { DOE_PLAN, INSTRUMENT_LOG, PRE_TEST } from "@/lib/tool-id"

import { REGISTER } from "../instrument-picks"
import {
  keptId,
  list,
  longText,
  NO,
  OPEN,
  rolePick,
  rowStates,
  text,
  YES,
  type RegisterTable,
  type RowState,
} from "../settled-tables"
import { runs, textOf } from "./doe-tables"
import { checks } from "./pre-test-tables"

// The log of what did not go as planned on P6.4 (non-conformances), the question over it,
// and what is wrong between the two.

export const IN_REVIEW = "In Review"

export const CLOSED = "Closed"

export const ANY_DEVIATION = "anyDeviation"

export const SAY_WHETHER = "Say whether anything went wrong."

export const ADD_DEVIATION = "Add the deviation below."

export const LOG_HAS_ONE = "The log below has a deviation."

const INSTRUMENTS = "instruments"

export const ncrs: Omit<RegisterTable, "count"> = {
  least: 0,
  plural: "deviations",
  settledWhen: { status: CLOSED },
  field: {
    key: "ncrs",
    label: "Experimental anomaly & non-conformance (NCR) log",
    type: "table",
    required: false,
    confirmRemove: true,
    rowName: { column: "id", fallback: "NCR" },
    columns: [
      keptId("NCR ID", "NCR-", "lastNcr"),
      {
        key: "affected",
        label: "Affected Run / Sensor",
        type: "select",
        multiple: true,
        options: [],
        optionsFrom: [
          // A run has no name but its ID.
          {
            tool: DOE_PLAN,
            field: runs.field.key,
            column: "id",
            describedBy: "id",
          },
          {
            tool: PRE_TEST,
            field: checks.field.key,
            column: "id",
            describedBy: "item",
          },
          {
            tool: INSTRUMENT_LOG,
            field: INSTRUMENTS,
            column: "id",
            describedBy: "name",
          },
        ],
        required: true,
      },
      longText("deviation", "Deviation / Anomaly Description"),
      longText("cause", "Root Cause"),
      longText("action", "Corrective Action"),
      text("impact", "Impact on Data"),
      rolePick("owner", "Owner"),
      list("status", "Status", [OPEN, IN_REVIEW, CLOSED], OPEN, {
        [CLOSED]: "good",
      }),
    ],
  },
}

// Each deviation, closed once it is complete and on Closed. `records` hold the plan and
// the checks. The instruments are those P6.2 holds a copy of, so an approved phase needs
// nothing from outside it.
export const ncrStates = (
  payload: JsonObject | undefined,
  records: GateWork["records"]
): RowState[] =>
  rowStates(ncrs, payload, {
    ...records,
    [INSTRUMENT_LOG]: { [INSTRUMENTS]: tableOf(records[PRE_TEST], REGISTER) },
  })

const answerOf = (payload: JsonObject | undefined) =>
  textOf(payload ?? {}, ANY_DEVIATION)

// Where the question and the log say two different things.
function disagreement(payload: JsonObject | undefined): string | undefined {
  const hasRow = tableOf(payload, ncrs.field.key).length > 0

  switch (answerOf(payload)) {
    case YES:
      return hasRow ? undefined : ADD_DEVIATION
    case NO:
      return hasRow ? LOG_HAS_ONE : undefined
    default:
      return undefined
  }
}

// What is wrong with the answer to the question, for the check.
export const questionProblem = (payload: JsonObject | undefined) =>
  [YES, NO].includes(answerOf(payload)) ? disagreement(payload) : SAY_WHETHER

// The same for the screen, which marks an empty answer as every required one.
export const analysisProblems = (payload: JsonObject) => {
  const message = disagreement(payload)

  return message === undefined ? [] : [{ field: ANY_DEVIATION, message }]
}

// "3 of 3", "None" once the team said that nothing went wrong, and "-" before.
export const closedText = (
  payload: JsonObject | undefined,
  states: readonly RowState[]
): string =>
  states.length > 0
    ? `${states.filter(({ isSettled }) => isSettled).length} of ${states.length}`
    : answerOf(payload) === NO
      ? "None"
      : "-"
