import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO, ZERO_OR_MORE } from "@/lib/calculations"
import { WHOLE_NUMBER } from "@/lib/definitive-spec"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { dryMassOf } from "@/lib/prelim-layout"
import { NOT_SET, numberText, rounded } from "@/lib/project-limits"
import { PRELIM_LAYOUT } from "@/lib/tool-id"
import {
  CLEAN,
  DFMA_ROWS,
  NOT_MET,
  NOTHING,
  PASS,
  WIP,
  YES,
  type DfmaId,
} from "@/workbooks/02C/lists"

// The sums and rules of CAD Clash & DFMA (02C-S02.3.3), on the page as it is typed,
// on the server, and in G-3.8 and G-3.9.

export const PERCENT_RANGE = "Enter a number from 0 to 100."

const numberIn = z.number().optional().catch(undefined)

const validWholeAboveZero = (value: JsonObject[string]) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 && Number.isInteger(num) ? num : undefined
}

const validWholeZeroOrMore = (value: JsonObject[string]) => {
  const num = numberIn.parse(value)

  return num !== undefined && num >= 0 && Number.isInteger(num)
    ? num
    : undefined
}

const validPositive = (value: JsonObject[string]) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 ? num : undefined
}

const validPercent = (value: JsonObject[string]) => {
  const num = numberIn.parse(value)

  return num !== undefined && num >= 0 && num <= 100 ? num : undefined
}

// Clean when Tree Clean? is Yes, Hard Clashes is 0 and Fits Locked? is Yes; else WIP.
export function cadStatusOf(row: JsonObject): typeof CLEAN | typeof WIP {
  const clashes = validWholeZeroOrMore(row.clashes)

  return row.treeClean === YES && clashes === 0 && row.fitsLocked === YES
    ? CLEAN
    : WIP
}

export const isCadClean = (row: JsonObject) => cadStatusOf(row) === CLEAN

export const totalClashesOf = (rows: readonly JsonObject[]) =>
  rows.reduce((sum, row) => sum + (validWholeZeroOrMore(row.clashes) ?? 0), 0)

// Sum of valid positive whole BOM Lines across the CAD check table. Undefined when
// no row has a valid count yet.
export function totalBomLinesOf(
  rows: readonly JsonObject[]
): number | undefined {
  const counts = rows.flatMap((row) => {
    const count = validWholeAboveZero(row.bomLines)

    return count === undefined ? [] : [count]
  })

  return counts.length === 0
    ? undefined
    : counts.reduce((sum, count) => sum + count, 0)
}

// The total BOM Lines for DFM-01: undefined while there are no CAD rows or any row
// is missing a valid positive whole BOM Lines count, so DFM-01 never says Pass with
// a missing number.
function completeBomLinesOf(rows: readonly JsonObject[]): number | undefined {
  if (rows.length === 0) {
    return undefined
  }

  let total = 0

  for (const row of rows) {
    const count = validWholeAboveZero(row.bomLines)

    if (count === undefined) {
      return undefined
    }

    total += count
  }

  return total
}

export type DfmaResultRow = {
  id: DfmaId
  target?: number
  actual?: number
  result: typeof PASS | typeof NOT_MET | typeof NOTHING
}

function dfmaRowsOf(payload: JsonObject | undefined): JsonObject[] {
  const saved = tableOf(payload, "dfma")

  return DFMA_ROWS.map((fixed, index) => ({ ...saved[index], ...fixed }))
}

function compareDfma(
  id: DfmaId,
  target: number | undefined,
  actual: number | undefined
): typeof PASS | typeof NOT_MET | typeof NOTHING {
  if (target === undefined || actual === undefined) {
    return NOTHING
  }

  const met =
    id === "DFM-05"
      ? rounded(actual) >= rounded(target)
      : rounded(actual) <= rounded(target)

  return met ? PASS : NOT_MET
}

export function dfmaResultsOf(
  payload: JsonObject | undefined,
  { limits, records }: Pick<Around, "limits" | "records">
): DfmaResultRow[] {
  const cadRows = tableOf(payload, "cad")
  const dfmaRows = dfmaRowsOf(payload)
  const bomLines = completeBomLinesOf(cadRows)
  const dryMass = dryMassOf(records[PRELIM_LAYOUT])
  const maxMass = limits.max_dry_mass ?? undefined

  return DFMA_ROWS.map(({ id }, index) => {
    const row = dfmaRows[index] ?? {}

    let target: number | undefined
    let actual: number | undefined

    switch (id) {
      case "DFM-01":
        target = validWholeAboveZero(row.target)
        actual = bomLines
        break
      case "DFM-02":
        target = validWholeAboveZero(row.target)
        actual = validWholeAboveZero(row.actual)
        break
      case "DFM-03":
        target = validPositive(row.target)
        actual = validPositive(row.actual)
        break
      case "DFM-04":
        target = maxMass
        actual = dryMass
        break
      case "DFM-05":
        target = 100
        actual = validPercent(row.actual)
        break
    }

    return { id, target, actual, result: compareDfma(id, target, actual) }
  })
}

export function cadDfmaValues(
  payload: JsonObject,
  around: Pick<Around, "limits" | "records">
): JsonObject {
  const cadRows = tableOf(payload, "cad")
  const cleanCount = cadRows.filter(isCadClean).length
  const fitsLockedCount = cadRows.filter((row) => row.fitsLocked === YES).length
  const clashes = totalClashesOf(cadRows)
  const bomLines = totalBomLinesOf(cadRows) ?? 0
  const dfmaSaved = dfmaRowsOf(payload)
  const dfmaResults = dfmaResultsOf(payload, around)

  return {
    cad: cadRows.map((row) => ({ ...row, status: cadStatusOf(row) })),
    cadClean: `${cleanCount} of ${cadRows.length}`,
    hardClashes: String(clashes),
    fitsLocked: `${fitsLockedCount} of ${cadRows.length}`,
    bomLines: String(bomLines),
    dfma: dfmaSaved.map((row, index) => {
      const { id, target, actual, result } = dfmaResults[index]!

      return {
        ...row,
        ...(id === "DFM-04" && {
          target: target === undefined ? NOT_SET : numberText(target),
        }),
        ...((id === "DFM-01" || id === "DFM-04") && {
          actual: actual === undefined ? NOTHING : numberText(actual),
        }),
        result,
      }
    }),
  }
}

function checkWholeAboveZero(
  field: string,
  row: number,
  column: string,
  value: JsonObject[string]
): FieldError[] {
  const num = numberIn.parse(value)

  if (num === undefined) {
    return []
  }

  if (num <= 0) {
    return [{ field, row, column, message: ABOVE_ZERO }]
  }

  return Number.isInteger(num)
    ? []
    : [{ field, row, column, message: WHOLE_NUMBER }]
}

function checkAboveZero(
  field: string,
  row: number,
  column: string,
  value: JsonObject[string]
): FieldError[] {
  const num = numberIn.parse(value)

  return num !== undefined && num <= 0
    ? [{ field, row, column, message: ABOVE_ZERO }]
    : []
}

// What is wrong beyond the cells' own rules: negative or non-whole Hard Clashes,
// non-positive or non-whole BOM Lines, and out-of-range or non-whole DFMA targets
// and actuals.
export function cadDfmaProblems(payload: JsonObject): FieldError[] {
  const cadErrors = tableOf(payload, "cad").flatMap((row, index) => {
    const errors: FieldError[] = []
    const clashes = numberIn.parse(row.clashes)

    if (clashes !== undefined) {
      if (clashes < 0) {
        errors.push({
          field: "cad",
          row: index,
          column: "clashes",
          message: ZERO_OR_MORE,
        })
      } else if (!Number.isInteger(clashes)) {
        errors.push({
          field: "cad",
          row: index,
          column: "clashes",
          message: WHOLE_NUMBER,
        })
      }
    }

    errors.push(...checkWholeAboveZero("cad", index, "bomLines", row.bomLines))

    return errors
  })

  const dfmaRows = dfmaRowsOf(payload)

  const dfmaErrors = DFMA_ROWS.flatMap(({ id }, index): FieldError[] => {
    const row = dfmaRows[index] ?? {}

    switch (id) {
      case "DFM-01":
        return checkWholeAboveZero("dfma", index, "target", row.target)
      case "DFM-02":
        return [
          ...checkWholeAboveZero("dfma", index, "target", row.target),
          ...checkWholeAboveZero("dfma", index, "actual", row.actual),
        ]
      case "DFM-03":
        return [
          ...checkAboveZero("dfma", index, "target", row.target),
          ...checkAboveZero("dfma", index, "actual", row.actual),
        ]
      case "DFM-04":
        return []
      case "DFM-05": {
        const actual = numberIn.parse(row.actual)

        return actual !== undefined && (actual < 0 || actual > 100)
          ? [
              {
                field: "dfma",
                row: index,
                column: "actual",
                message: PERCENT_RANGE,
              },
            ]
          : []
      }
    }
  })

  return [...cadErrors, ...dfmaErrors]
}
