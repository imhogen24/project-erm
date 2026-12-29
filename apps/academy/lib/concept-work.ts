import type { JsonObject } from "@imhogen/engine/db/schema"
import { columnSum } from "@imhogen/engine/fields/computed-columns"
import { isWaiting } from "@imhogen/engine/fields/kept-ids"
import { filledItems, listItems } from "@imhogen/engine/fields/list-cell"
import { joinPicks, picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import {
  EITHER,
  FROZEN,
  LEAST_OPTIONS,
  NO_STAGE,
  optionParts,
} from "@/workbooks/02B/fixed-rows"

export { LEAST_OPTIONS, optionParts }

// What the screens of 02B work out and what is wrong on them beyond the cells' own
// rules, on the page as they are typed, on the server and in the phase's checks.

const text = z.string().catch("")

const textIn = (row: JsonObject, column: string) =>
  text.parse(row[column]).trim()

// The rows that count: a row somebody has not named yet is no function, stage or
// organ.
const named = (rows: readonly JsonObject[]) =>
  rows.filter((row) => textIn(row, "name") !== "")

export const countNamed = (payload: JsonObject | undefined, table: string) =>
  named(tableOf(payload, table)).length

// No verb starts with one of these.
const NOT_A_VERB = ["a", "an", "the", "of", "for", "to", "and", "with"]

export const VERB_NOUN_OK = "OK"

// Whether a name can be a verb and a noun, such as "Peel Tubers". No code knows a
// verb, so this tests what it can and the supervisor judges the rest.
export function verbNounOf(name: string): string {
  const words = name.trim().split(/\s+/)

  if (words[0] === "") {
    return "-"
  }

  const first = words[0]!.replace(/[^\p{L}\p{N}]+$/u, "").toLowerCase()

  return words.filter((word) => /^\p{L}/u.test(word)).length >= 2 &&
    !NOT_A_VERB.includes(first)
    ? VERB_NOUN_OK
    : "Add a verb and a noun"
}

// By the ID of each function, the evoked functions that name it as a parent. One just
// added has no ID until it is saved.
function evokedByParent(
  evokedFunctions: readonly JsonObject[]
): ReadonlyMap<string, readonly string[]> {
  const byParent = new Map<string, string[]>()

  for (const row of evokedFunctions) {
    const own = textIn(row, "id")

    if (isWaiting(own)) {
      continue
    }

    const parents = picksOf(textIn(row, "parents")).filter(
      (parent) => !isWaiting(parent)
    )

    for (const parent of parents) {
      const evoked = byParent.get(parent)

      if (evoked) {
        evoked.push(own)
      } else {
        byParent.set(parent, [own])
      }
    }
  }

  return byParent
}

export function functionValues(payload: JsonObject): JsonObject {
  const functions = tableOf(payload, "functions")
  const evokedFunctions = tableOf(payload, "evokedFunctions")

  const evoked = evokedByParent(evokedFunctions)

  const functionCount = named(functions).length
  const evokedCount = named(evokedFunctions).length

  return {
    functions: functions.map((row) => ({
      ...row,
      evokedRef: joinPicks([...(evoked.get(textIn(row, "id")) ?? ["-"])]),
      verbNoun: verbNounOf(textIn(row, "name")),
    })),
    evokedFunctions: evokedFunctions.map((row) => ({
      ...row,
      verbNoun: verbNounOf(textIn(row, "name")),
    })),
    functionCount: String(functionCount),
    evokedCount: String(evokedCount),
    totalCount: String(functionCount + evokedCount),
  }
}

export const COVERED = "3 or more"

export const coverageOf = (row: JsonObject) =>
  filledItems({ fields: optionParts }, listItems.parse(row.options)) >=
  LEAST_OPTIONS
    ? COVERED
    : "Add options"

// The sum of the weights, rounded to two decimals.
export const totalWeight = (payload: JsonObject | undefined) =>
  columnSum(payload?.matrix, "weight")

export const FULL_WEIGHT = 100

// "98.0%", or "99.96%" where one decimal would hide what is missing.
export const weightText = (weight: number) =>
  `${weight.toFixed(Number.isInteger(Number((weight * 10).toFixed(6))) ? 1 : 2)}%`

export const matrixValues = (payload: JsonObject): JsonObject => ({
  matrix: tableOf(payload, "matrix").map((row) => ({
    ...row,
    coverage: coverageOf(row),
  })),
  totalWeight: weightText(totalWeight(payload)),
})

export const isFrozen = (row: JsonObject) => row.frozen === FROZEN

export const frozenText = (payload: JsonObject | undefined) => {
  const organs = tableOf(payload, "organs")

  return `${organs.filter(isFrozen).length} of ${organs.length}`
}

export const organValues = (payload: JsonObject): JsonObject => ({
  organCount: String(countNamed(payload, "organs")),
  frozenCount: frozenText(payload),
})

// Whether an operand says what surrounds the process or what informs it.
export const hasEither = (row: JsonObject) =>
  EITHER.some((key) => textIn(row, key) !== "")

export function transformationProblems(payload: JsonObject): FieldError[] {
  const stages = tableOf(payload, "stages")

  const isEndMissing = ["previous", "next"].some(
    (column) => !stages.some((row) => row[column] === NO_STAGE)
  )

  return [
    ...tableOf(payload, "operands").flatMap((row, index): FieldError[] =>
      hasEither(row)
        ? []
        : [
            {
              field: "operands",
              row: index,
              column: EITHER[0],
              message:
                "Fill in the environment, the information system or both.",
            },
          ]
    ),
    ...(isEndMissing
      ? [
          {
            field: "stages",
            message: "One stage must be the first and one the last.",
          },
        ]
      : []),
  ]
}

// A name that is still empty is the required cell's to report.
export const functionProblems = (payload: JsonObject): FieldError[] =>
  ["functions", "evokedFunctions"].flatMap((field) =>
    tableOf(payload, field).flatMap((row, index): FieldError[] =>
      ["-", VERB_NOUN_OK].includes(verbNounOf(textIn(row, "name")))
        ? []
        : [
            {
              field,
              row: index,
              column: "name",
              message: 'Start with a verb, then a noun, such as "Peel Tubers".',
            },
          ]
    )
  )

// Too few options are the list's own to report (`leastItems`).
export function matrixProblems(payload: JsonObject): FieldError[] {
  const rows = tableOf(payload, "matrix")
  const picks = rows.map((row) => picksOf(textIn(row, "functions")))
  const weight = totalWeight(payload)

  return [
    ...rows.flatMap((row, index): FieldError[] =>
      row.weight === 0
        ? [
            {
              field: "matrix",
              row: index,
              column: "weight",
              message: "The weight must be more than 0.",
            },
          ]
        : []
    ),
    ...picks.flatMap((own, index): FieldError[] => {
      const twice = own.find((pick) =>
        picks.some((others, at) => at !== index && others.includes(pick))
      )

      return twice === undefined
        ? []
        : [
            {
              field: "matrix",
              row: index,
              column: "functions",
              message: `${twice} is already in another row.`,
            },
          ]
    }),
    ...(weight === FULL_WEIGHT
      ? []
      : [
          {
            field: "matrix",
            message: `The weights total ${weightText(weight)}. They must total 100%.`,
          },
        ]),
  ]
}
