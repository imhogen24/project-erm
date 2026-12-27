import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO, NO_BASIS } from "@/lib/calculations"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { limitOf, NOT_SET, rounded, withUnit } from "@/lib/project-limits"
import { leftText } from "@/lib/total-within"

// The sums and rules of Definitive Spec (02C-P5b.1-2), on the page as it is typed,
// on the server, in G-3.7, and in later phases that read the preliminary BOM total.

export const WHOLE_NUMBER = "Enter a whole number."

const numberIn = z.number().optional().catch(undefined)

const text = z.string().catch("")

const textIn = (row: JsonObject, key: string) => text.parse(row[key]).trim()

const budgetLimit = limitOf("budget_cap")

const validQuantity = (value: JsonObject[string]) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 && Number.isInteger(num) ? num : undefined
}

const validCost = (value: JsonObject[string]) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 ? num : undefined
}

// Quantity times unit cost, rounded to two decimals, or undefined while either is
// missing or invalid.
export function lineTotalOf(row: JsonObject): number | undefined {
  const qty = validQuantity(row.quantity)
  const cost = validCost(row.unitCost)

  return qty === undefined || cost === undefined
    ? undefined
    : Math.round(qty * cost * 100) / 100
}

// Whether a row has a part name typed in (matching the sheet's COUNTA of Part Name).
export const hasPartName = (row: JsonObject) => textIn(row, "name") !== ""

// The parts with a name typed in. Empty starter rows do not count as specified parts.
export const namedPartsOf = (payload: JsonObject | undefined) =>
  tableOf(payload, "parts").filter(hasPartName)

// Total preliminary BOM cost (GHS), as a pure function of the saved answers for
// G-3.7 and later phases. Undefined when there are no parts.
export function bomTotalOf(
  payload: JsonObject | undefined
): number | undefined {
  const parts = tableOf(payload, "parts")

  if (parts.length === 0) {
    return undefined
  }

  return rounded(
    parts.reduce((sum, row) => sum + (lineTotalOf(row) ?? 0), 0)
  )
}

const hasStrengthBasis = (row: JsonObject) =>
  picksOf(textIn(row, "models")).length > 0 || textIn(row, "otherBasis") !== ""

// Whether a part row has every required field filled in with valid values and a
// strength basis (either a calculation or Other Strength Basis).
export function isPartComplete(row: JsonObject): boolean {
  return (
    textIn(row, "name") !== "" &&
    textIn(row, "material") !== "" &&
    textIn(row, "treatment") !== "" &&
    hasStrengthBasis(row) &&
    textIn(row, "cadFileName") !== "" &&
    validQuantity(row.quantity) !== undefined &&
    validCost(row.unitCost) !== undefined &&
    textIn(row, "tolerance") !== ""
  )
}

export function definitiveSpecValues(
  payload: JsonObject,
  { limits }: Pick<Around, "limits">
): JsonObject {
  const parts = tableOf(payload, "parts")
  const namedCount = parts.filter(hasPartName).length

  const pieces = parts.reduce(
    (sum, row) => sum + (validQuantity(row.quantity) ?? 0),
    0
  )

  const total = bomTotalOf(payload) ?? 0
  const cap = limits.budget_cap

  return {
    partsCount: String(namedCount),
    piecesCount: String(pieces),
    bomTotal: withUnit(budgetLimit, total),
    budgetCap: cap === null ? NOT_SET : withUnit(budgetLimit, cap),
    budgetLeft: leftText("budget_cap", total, cap),
  }
}

// What is wrong beyond the cells' own rules: missing strength basis, non-positive or
// non-whole Qty, and non-positive Unit Cost. Duplicate CAD File Name is reported by
// the engine's `unique` rule.
export function definitiveSpecProblems(payload: JsonObject): FieldError[] {
  return tableOf(payload, "parts").flatMap((row, index) => {
    const errors: FieldError[] = []

    if (!hasStrengthBasis(row)) {
      errors.push({
        field: "parts",
        row: index,
        column: "otherBasis",
        message: NO_BASIS,
      })
    }

    const qty = numberIn.parse(row.quantity)

    if (qty !== undefined) {
      if (qty <= 0) {
        errors.push({
          field: "parts",
          row: index,
          column: "quantity",
          message: ABOVE_ZERO,
        })
      } else if (!Number.isInteger(qty)) {
        errors.push({
          field: "parts",
          row: index,
          column: "quantity",
          message: WHOLE_NUMBER,
        })
      }
    }

    const cost = numberIn.parse(row.unitCost)

    if (cost !== undefined && cost <= 0) {
      errors.push({
        field: "parts",
        row: index,
        column: "unitCost",
        message: ABOVE_ZERO,
      })
    }

    return errors
  })
}
