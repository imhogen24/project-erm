import type { JsonObject } from "@imhogen/engine/db/schema"

import { INSTRUMENT_LOG } from "@/lib/tool-id"

import {
  keptId,
  list,
  NO,
  register,
  resultOf,
  rolePick,
  text,
  YES,
} from "../settled-tables"
import { numberOf } from "./doe-tables"

// The two tables of P6.2 as data, and what is wrong in a row of the second. What they add
// up to, and whether the team may test, is in pre-test-values.ts.

export const CLEARED = "Cleared"

export const HOLD = "Hold"

export const PASS = "Pass"

export const OVER = "Over"

// The table of P2.3 with every instrument and its certificate.
const INSTRUMENTS = "instruments"

// The hidden copy of the instruments of P2.3 that both screens after the plan keep: today's
// while the phase is open, and from the submission on those it was judged by.
export const REGISTER = "register"

export const registerCopy = {
  key: REGISTER,
  label: "Instruments",
  type: "table" as const,
  inherited: { tool: INSTRUMENT_LOG, field: INSTRUMENTS },
  systemFilled: true as const,
  hidden: true as const,
  columns: [
    { key: "id", label: "Ins ID", type: "text" as const },
    { key: "name", label: "Instrument Name & Model", type: "text" as const },
  ],
}

// One or more instruments of P2.3.
export const instrumentPick = {
  key: "instruments",
  label: "Instruments",
  type: "select" as const,
  multiple: true as const,
  options: [],
  optionsFrom: [
    {
      tool: INSTRUMENT_LOG,
      field: INSTRUMENTS,
      column: "id",
      describedBy: "name",
    },
  ],
}

export const checks = register({
  key: "checks",
  label: "Pre-test equipment, calibration & safety checks",
  least: 5,
  plural: "checks",
  settledWhen: { cleared: YES },
  count: { key: "checksCleared", label: "Checks cleared" },
  columns: [
    keptId("Check ID", "PRE-", "lastCheck"),
    text("item", "Pre-Test Verification Item"),
    instrumentPick,
    { key: "reference", label: "Std Ref", type: "text" },
    rolePick("owner", "Owner"),
    text("target", "Target Spec"),
    text("actual", "Actual Check"),
    {
      key: "checkedOn",
      label: "Checked On",
      type: "date",
      notFuture: true,
      required: true,
    },
    list("cleared", "Cleared?", [YES, NO], NO, { [YES]: "good" }),
    { key: "notes", label: "Verification Notes", type: "longText" },
    resultOf("clearance", "Clearance", { [CLEARED]: "good", [HOLD]: "bad" }),
  ],
})

const ONE_OF_TWO = "One of the two must be more than 0."

const ABOVE_0 = "This must be more than 0."

const FROM_0 = "This cannot be below 0."

export function wrongInQuantity(row: JsonObject) {
  const nominal = numberOf(row, "nominal")
  const typeA = numberOf(row, "typeA")
  const typeB = numberOf(row, "typeB")

  const below0 = [
    { column: "typeA", value: typeA },
    { column: "typeB", value: typeB },
  ].filter(({ value }) => value !== undefined && value < 0)

  return [
    ...(nominal !== undefined && nominal <= 0
      ? [{ column: "nominal", message: ABOVE_0 }]
      : []),
    ...below0.map(({ column }) => ({ column, message: FROM_0 })),
    ...(typeA === 0 && typeB === 0
      ? [{ column: "typeB", message: ONE_OF_TWO }]
      : []),
  ]
}

const number = (key: string, label: string) => ({
  key,
  label,
  type: "number" as const,
  required: true,
})

const shortResult = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  wraps: true as const,
  isShort: true as const,
})

export const uncertainty = register({
  key: "uncertainty",
  label: "Measurement uncertainty budget",
  least: 5,
  plural: "quantities",
  settledWhen: {},
  wrongIn: (row) => wrongInQuantity(row)[0],
  count: { key: "highestUncertainty", label: "Highest relative uncertainty" },
  columns: [
    keptId("Unc ID", "UNC-", "lastQuantity"),
    text("quantity", "Measured Quantity"),
    text("unit", "Unit"),
    number("nominal", "Nominal Value"),
    number("typeA", "Type A u_A"),
    number("typeB", "Type B u_B"),
    shortResult("combined", "Comb. u_c"),
    shortResult("expanded", "Exp. U (k=2)"),
    shortResult("relative", "Rel. Unc (%)"),
    resultOf("gate", "Gate", { [PASS]: "good", [OVER]: "bad" }),
  ],
})
