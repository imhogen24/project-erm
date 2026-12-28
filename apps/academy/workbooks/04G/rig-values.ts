import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf } from "@/lib/cell-values"
import { tableOf, type GateWork } from "@/lib/gate"
import {
  limitOf,
  NOT_SET,
  numberText,
  rounded,
  withUnit,
} from "@/lib/project-limits"
import { leftText } from "@/lib/total-within"

import { totalsOf } from "../settled-tables"
import {
  architecture,
  parts,
  wrongInPart,
  wrongInSubsystem,
} from "./rig-tables"

// What the app works out on P7.2 and what is wrong in it, as it is typed.

const BUDGET = "max_poc_budget"

// What one line costs, once its quantity and its unit cost can be used.
function lineCostOf(row: JsonObject): number | undefined {
  const quantity = numberOf(row.quantity)
  const unitCost = numberOf(row.unitCost)

  return quantity === undefined ||
    unitCost === undefined ||
    wrongInPart(row).length > 0
    ? undefined
    : rounded(quantity * unitCost)
}

// The sum of the lines, or nothing while no line has a cost.
export function pocCostOf(payload: JsonObject | undefined): number | undefined {
  const costs = tableOf(payload, parts.field.key).flatMap(
    (row) => lineCostOf(row) ?? []
  )

  return costs.length === 0
    ? undefined
    : rounded(costs.reduce((sum, cost) => sum + cost, 0))
}

export function rigValues(
  payload: JsonObject,
  { records, limits }: Pick<GateWork, "records" | "limits">
): JsonObject {
  const cost = pocCostOf(payload) ?? 0
  const { [BUDGET]: cap } = limits

  return {
    ...totalsOf(architecture, parts)(payload, records),
    [parts.field.key]: tableOf(payload, parts.field.key).map((row) => {
      const line = lineCostOf(row)

      return { ...row, totalCost: line === undefined ? "-" : numberText(line) }
    }),
    pocCost: withUnit(limitOf(BUDGET), cost),
    budgetCap: cap === null ? NOT_SET : withUnit(limitOf(BUDGET), cap),
    budgetLeft: leftText(BUDGET, cost, cap),
  }
}

export const rigProblems = (payload: JsonObject): FieldError[] =>
  [
    { table: architecture.field.key, wrongIn: wrongInSubsystem },
    { table: parts.field.key, wrongIn: wrongInPart },
  ].flatMap(({ table, wrongIn }) =>
    tableOf(payload, table).flatMap((each, row) =>
      wrongIn(each).map((wrong) => ({ field: table, row, ...wrong }))
    )
  )
