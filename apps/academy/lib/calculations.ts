import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { rounded } from "@/lib/project-limits"
import {
  AT_LEAST,
  AT_MOST,
  checks,
  equationNamed,
  inputCells,
  OWN,
  ownCells,
  positiveIn,
  SAFETY_FACTOR,
  withLimit,
  type Check,
} from "@/workbooks/02C/equations"
import { FAIL, NOTHING, PASS, VERIFIED } from "@/workbooks/02C/lists"

// The arithmetic and the rules of Math & Constr Groups, on the page as it is typed, on
// the server and in the checks. Nothing it works out is ever stored.

const text = z.string().catch("")

const textIn = (row: JsonObject, key: string) => text.parse(row[key]).trim()

const checkIn = z.enum(checks).optional().catch(undefined)

// One calculation, for its own screen and for every later phase: the simulation compares
// its results with these.
export type Calculation = {
  // MM-1.
  id: string
  purpose: string
  // Nothing while an input is missing.
  result?: number
  // "" for a factor.
  unit: string
  check?: Check
  // Nothing for one that needs none, or while it is not filled in.
  limit?: number
  // The safety factor, or how far a result is within its limit: 1 is right on it.
  factor?: number
  // Its inputs can never pass, such as a drum that touches its shell.
  isImpossible: boolean
  // The result is a safety factor itself.
  isFactor: boolean
}

// Divided before anything is rounded, so a very small result still has its factor.
function factorOf(check: Check, result: number, limit: number) {
  const factor = rounded(check === AT_LEAST ? result / limit : limit / result)

  return Number.isFinite(factor) ? factor : undefined
}

// The result of a row, its unit and how it is checked.
function solved(row: JsonObject) {
  if (row.equation === OWN) {
    const value = positiveIn(row, ownCells.result)
    const unit = textIn(row, ownCells.unit)
    const check = checkIn.parse(row[ownCells.check])

    const isFilledIn =
      value !== undefined &&
      check !== undefined &&
      unit !== "" &&
      textIn(row, ownCells.equation) !== ""

    return {
      unit,
      check,
      hasNoLimit: false,
      ...(isFilledIn && { found: { value, isImpossible: false } }),
    }
  }

  const equation = equationNamed(row.equation)

  return (
    equation && {
      unit: equation.unit,
      check: equation.check,
      hasNoLimit: equation.hasNoLimit === true,
      found: equation.solve(row),
    }
  )
}

function calculationOf(row: JsonObject): Calculation {
  const named = { id: textIn(row, "id"), purpose: textIn(row, "purpose") }
  const work = solved(row)

  if (!work) {
    return { ...named, unit: "", isImpossible: false, isFactor: false }
  }

  const { unit, check, hasNoLimit: isFactor, found } = work
  const limit = isFactor ? undefined : positiveIn(row, "limit")
  const base = { ...named, unit, check, limit, isFactor }

  if (!found || !check) {
    return { ...base, isImpossible: false }
  }

  const { value, isImpossible } = found

  return {
    ...base,
    isImpossible,
    result: rounded(value),
    factor: isFactor
      ? rounded(value)
      : limit === undefined
        ? undefined
        : factorOf(check, value, limit),
  }
}

// What every later phase reads of this screen: each calculation of its saved answers, in
// the order of the table. Pure, and it never says what passes, as that needs the
// project's limit.
export const calculationsOf = (
  payload: JsonObject | undefined
): Calculation[] => tableOf(payload, "calculations").map(calculationOf)

// Whether a calculation passes. Nothing while something is missing.
export function passes(
  { check, result, limit, factor, isImpossible }: Calculation,
  minimumFactor: number | null
): boolean | undefined {
  if (isImpossible) {
    return false
  }

  if (check === SAFETY_FACTOR) {
    return factor === undefined || minimumFactor === null
      ? undefined
      : factor >= minimumFactor
  }

  if (result === undefined || limit === undefined) {
    return undefined
  }

  return check === AT_MOST ? result <= limit : result >= limit
}

// ---- How numbers are shown ----

const DECIMALS = 3

// With up to three decimals.
export const resultText = (value: number) =>
  String(Number(value.toFixed(DECIMALS)))

// Cut and not rounded, so 1.9996 never looks like the 2 it did not reach.
export const factorText = (value: number) =>
  String(Math.floor(rounded(value * 10 ** DECIMALS)) / 10 ** DECIMALS)

// "32.067 MPa".
function shownResult({ result, unit, isFactor }: Calculation) {
  if (result === undefined) {
    return NOTHING
  }

  return `${isFactor ? factorText(result) : resultText(result)} ${unit}`.trim()
}

const verdictText = (passed: boolean | undefined) =>
  passed === undefined ? NOTHING : passed ? PASS : FAIL

// ---- What the screen shows ----

const countOf = (count: number, all: number) => `${count} of ${all}`

export const isVerified = ({ status }: JsonObject) => status === VERIFIED

export const verifiedText = (rows: readonly JsonObject[]) =>
  countOf(rows.filter(isVerified).length, rows.length)

export const passedText = (
  calculations: readonly Calculation[],
  minimumFactor: number | null
) =>
  countOf(
    calculations.filter((each) => passes(each, minimumFactor)).length,
    calculations.length
  )

const picksIn = (row: JsonObject) => picksOf(textIn(row, "models"))

export function mathValues(
  payload: JsonObject,
  { limits }: Pick<Around, "limits">
): JsonObject {
  const minimum = limits.min_safety_factor
  const calculations = calculationsOf(payload)
  const byId = new Map(calculations.map((each) => [each.id, each]))

  const groups = tableOf(payload, "groups")

  const factors = calculations.flatMap(({ check, factor }) =>
    check === SAFETY_FACTOR && factor !== undefined ? [factor] : []
  )

  return {
    groups: groups.map((row) => ({
      ...row,
      modelResults:
        picksIn(row)
          .flatMap((id) => {
            const picked = byId.get(id)

            // One that was removed says so under its own cell.
            return picked ? [`${id}: ${shownResult(picked)}`] : []
          })
          .join("; ") || NOTHING,
    })),
    groupsVerified: verifiedText(groups),
    calculations: tableOf(payload, "calculations").map((row, index) => {
      const calculation = calculations[index]!

      return {
        ...row,
        result: shownResult(calculation),
        ratio:
          calculation.factor === undefined
            ? NOTHING
            : factorText(calculation.factor),
        pass: verdictText(passes(calculation, minimum)),
      }
    }),
    calculationsPassed: passedText(calculations, minimum),
    lowestFactor:
      factors.length === 0 ? NOTHING : factorText(Math.min(...factors)),
  }
}

// ---- What is wrong beyond the cells' own rules ----

export const ABOVE_ZERO = "Enter a number above 0."

export const ZERO_OR_MORE = "Enter 0 or more."

export const NO_BASIS = "Pick a calculation or say what it is based on."

export const NO_KEY_METRIC = "Fill in the key metric."

const numberIn = z.number().optional().catch(undefined)

// The numbers of a card that cannot be right. An empty one is the required cell's to
// report.
const wrongNumbers = (row: JsonObject, index: number): FieldError[] =>
  [
    ...inputCells.filter(({ usedBy }) =>
      usedBy.some((name) => name === row.equation)
    ),
    ...(row.equation === OWN
      ? [{ key: ownCells.result, mayBeZero: false }]
      : []),
    ...(withLimit.some((name) => name === row.equation)
      ? [{ key: "limit", mayBeZero: false }]
      : []),
  ].flatMap(({ key, mayBeZero }) => {
    const value = numberIn.parse(row[key])

    return value === undefined || value > 0 || (mayBeZero && value === 0)
      ? []
      : [
          {
            field: "calculations",
            row: index,
            column: key,
            message: mayBeZero ? ZERO_OR_MORE : ABOVE_ZERO,
          },
        ]
  })

export function mathProblems(payload: JsonObject): FieldError[] {
  const baseless = tableOf(payload, "groups").flatMap((row, index) =>
    picksIn(row).length > 0
      ? []
      : [
          { column: "otherBasis", message: NO_BASIS },
          { column: "keyMetric", message: NO_KEY_METRIC },
        ].flatMap((problem) =>
          textIn(row, problem.column) === ""
            ? [{ field: "groups", row: index, ...problem }]
            : []
        )
  )

  return [
    ...baseless,
    ...tableOf(payload, "calculations").flatMap(wrongNumbers),
  ]
}
