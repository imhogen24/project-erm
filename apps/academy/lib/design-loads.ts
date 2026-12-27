import type { JsonObject } from "@imhogen/engine/db/schema"
import { rowFilledText } from "@imhogen/engine/fields/computed-columns"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO, isVerified, resultText } from "@/lib/calculations"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { rounded } from "@/lib/project-limits"
import { COMPLETE, completeRule, NOTHING } from "@/workbooks/02C/lists"

// The sums and rules of Constr Reqs & Loads, on the page as they are typed, on the
// server and in the checks.

export const ONE_OR_MORE = "Enter 1 or more."

const nominalIn = z.number().positive().optional().catch(undefined)

const factorIn = z.number().min(1).optional().catch(undefined)

// The nominal load times its dynamic factor. Nothing while one of them is missing or
// cannot be right.
export function designLoadOf({
  nominal,
  factor,
}: JsonObject): number | undefined {
  const load = nominalIn.parse(nominal)
  const times = factorIn.parse(factor)

  const product =
    load === undefined || times === undefined
      ? undefined
      : rounded(load * times)

  return Number.isFinite(product) ? product : undefined
}

export const isLoadVerified = (row: JsonObject) =>
  isVerified(row) && designLoadOf(row) !== undefined

export const isRequirementComplete = (row: JsonObject) =>
  rowFilledText(completeRule, row) === COMPLETE

const countOf = (rows: readonly JsonObject[], priority: string) =>
  String(rows.filter((row) => row.priority === priority).length)

export function requirementAndLoadValues(
  payload: JsonObject,
  { winner }: Pick<Around, "winner">
): JsonObject {
  const requirements = tableOf(payload, "requirements")
  const loads = tableOf(payload, "loads")

  return {
    // An earlier version has no such line (lib/live-values.ts).
    ...(winner !== undefined && { winningConcept: winner }),
    requirementCount: String(requirements.length),
    fixedCount: countOf(requirements, "F"),
    strongCount: countOf(requirements, "S"),
    wishCount: countOf(requirements, "W"),
    gapCount: String(
      requirements.filter((row) => !isRequirementComplete(row)).length
    ),
    loads: loads.map((row) => {
      const load = designLoadOf(row)

      return {
        ...row,
        designLoad: load === undefined ? NOTHING : resultText(load),
      }
    }),
    loadsVerified: `${loads.filter(isLoadVerified).length} of ${loads.length}`,
  }
}

const numberIn = z.number().optional().catch(undefined)

// What is wrong beyond the cells' own rules. An empty cell is the required cell's to
// report.
export const loadProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, "loads").flatMap((row, index) => {
    const nominal = numberIn.parse(row.nominal)
    const factor = numberIn.parse(row.factor)

    return [
      ...(nominal !== undefined && nominal <= 0
        ? [{ column: "nominal", message: ABOVE_ZERO }]
        : []),
      ...(factor !== undefined && factor < 1
        ? [{ column: "factor", message: ONE_OR_MORE }]
        : []),
    ].map((problem) => ({ field: "loads", row: index, ...problem }))
  })
