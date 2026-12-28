import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Column } from "@imhogen/engine/tools/define-tool"

import { numberOf } from "@/lib/cell-values"
import { EQUIPMENT } from "@/lib/equipment"
import { rounded } from "@/lib/project-limits"
import { EQUIPMENT_SCHEDULE } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  resultOf,
  rolePick,
  text,
  YES,
} from "../settled-tables"

// The tables of P5.1, which the screen, its rules and the checks read.

export const VARIABLES = "variables"

export const INTERLOCKS = "interlocks"

export const LEAST_VARIABLES = 8

export const LEAST_INTERLOCKS = 5

// The ordinary controls alone, with no separate safety system.
export const BPCS = "BPCS"

export const NOT_RISING =
  "Limits must rise from low trip to low alarm, target, high alarm and high trip."

export const NO_ALARM = "Add a low or a high alarm."

export const NO_TRIP = "Add a low or a high trip."

const number = (
  key: string,
  label: string,
  rest: { required?: true } = {}
): Column => ({ key, label, type: "number", ...rest })

// The numbers of a row, in the order in which they must rise.
const rising = ["lowTrip", "lowAlarm", "target", "highAlarm", "highTrip"]

// The first number that is not above the filled-in one before it.
function firstNotRising(row: JsonObject): string | undefined {
  let last: number | undefined

  for (const column of rising) {
    const value = numberOf(row[column])

    if (value === undefined) {
      continue
    }

    if (last !== undefined && rounded(value) <= rounded(last)) {
      return column
    }

    last = value
  }

  return undefined
}

// What is wrong with the limits of one row, by its column.
export function limitProblemsIn(
  row: JsonObject
): { column: string; message: string }[] {
  const hasNone = (...columns: string[]) =>
    columns.every((column) => numberOf(row[column]) === undefined)

  const notRising = firstNotRising(row)

  return [
    ...(notRising ? [{ column: notRising, message: NOT_RISING }] : []),
    ...(hasNone("lowAlarm", "highAlarm")
      ? [{ column: "highAlarm", message: NO_ALARM }]
      : []),
    ...(hasNone("lowTrip", "highTrip")
      ? [{ column: "highTrip", message: NO_TRIP }]
      : []),
  ]
}

export const variables = register({
  key: VARIABLES,
  label: "Critical process variables & operating / alarm / trip limits",
  least: LEAST_VARIABLES,
  plural: "variables",
  settledWhen: {},
  wrongIn: (row) => limitProblemsIn(row)[0],
  earlierScreens: [EQUIPMENT_SCHEDULE],
  count: { key: "limitsDefined", label: "Limits defined" },
  columns: [
    keptId("Ctl ID", "CTL-", "lastVariable"),
    {
      key: "machines",
      label: "Unit Operation / Tag",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: EQUIPMENT_SCHEDULE,
          field: EQUIPMENT,
          column: "id",
          describedBy: "name",
        },
      ],
      required: true,
    },
    text("variable", "Controlled Variable"),
    text("unit", "Unit"),
    number("target", "Normal Target", { required: true }),
    number("lowTrip", "Low-Low Trip"),
    number("lowAlarm", "Low Alarm"),
    number("highAlarm", "High Alarm"),
    number("highTrip", "High-High Trip"),
    text("action", "Action at Alarm / Trip"),
    list("layer", "Layer (BPCS/SIS)", [BPCS, "SIS (Safety)", "BPCS + SIS"]),
    // "-" in a row nobody has written in, so a new screen opens with no red.
    resultOf("defined", "Limit Defined?", {
      [YES]: "good",
      [NO]: "bad",
      "-": null,
    }),
  ],
})

export const interlocks = register({
  key: INTERLOCKS,
  label: "Interlock, startup/shutdown & fail-safe sequence matrix",
  least: LEAST_INTERLOCKS,
  plural: "interlocks",
  settledWhen: { verified: YES },
  count: { key: "interlocksVerified", label: "Interlocks verified" },
  columns: [
    keptId("Int ID", "INT-", "lastInterlock"),
    text("name", "Interlock / Sequence Name"),
    longText("condition", "Initiating Condition"),
    longText("action", "Automated Action"),
    text("failSafe", "Fail-Safe State"),
    list("layer", "Layer", [BPCS, "SIS", "BPCS + SIS"]),
    rolePick("owner", "Owner"),
    list("verified", "Verified?", [YES, NO], NO, { [YES]: "good" }),
  ],
})
