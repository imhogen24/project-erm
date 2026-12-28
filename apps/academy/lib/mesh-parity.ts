import type { JsonObject } from "@imhogen/engine/db/schema"
import { describedOption } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import {
  calculationsOf,
  factorText,
  resultText,
  type Calculation,
} from "@/lib/calculations"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import { limitOf, NOT_SET, rounded, withUnit } from "@/lib/project-limits"
import { MESH_PARITY, VV_CHARTER } from "@/lib/tool-id"
import {
  INVESTIGATE,
  NOTHING,
  PASS,
  REFINE_MESH,
} from "@/workbooks/02D/lists"
import { meshStudyTable, parityTable } from "@/workbooks/02D/mesh-tables"
import { loadCasesTable } from "@/workbooks/02D/tables"

// The sums, verdicts and rules of Mesh & Parity (02D-P4.2): on the page as it is
// typed, on the server and in the checks G-4.3 and G-4.4. All are pure functions of
// the saved answers (with the inherited calculations of 02C) and the project's limits.

export type MeshParityWork = Pick<GateWork, "records" | "limits">

const numberIn = z.number().optional().catch(undefined)

const text = z.string().catch("")

const textIn = (row: JsonObject | undefined, key: string) =>
  text.parse(row?.[key]).trim()

const above0 = (value: JsonObject[string] | undefined) => {
  const number = numberIn.parse(value)

  return number !== undefined && number > 0 ? number : undefined
}

const isWholeAbove0 = (value: number | undefined): value is number =>
  value !== undefined && Number.isInteger(value)

// Percentage rounded to six decimals before comparing, shown with up to three.
export const percentText = (value: number) => `${resultText(value)}%`

const meshLimitMeta = limitOf("mesh_change_limit")

const parityLimitMeta = limitOf("hand_calc_difference_limit")

// ---- Mesh convergence ----

// |fine - medium| / fine, as a percentage rounded to six decimals.
export function meshDeltaOf(
  mediumStress: number | undefined,
  fineStress: number | undefined
): number | undefined {
  if (
    mediumStress === undefined ||
    fineStress === undefined ||
    mediumStress <= 0 ||
    fineStress <= 0
  ) {
    return undefined
  }

  const delta = rounded(
    (Math.abs(fineStress - mediumStress) / fineStress) * 100
  )

  return Number.isFinite(delta) ? delta : undefined
}

// Mesh delta must be strictly below the limit.
export function meshPasses(
  delta: number | undefined,
  limit: number | null
): boolean | undefined {
  if (delta === undefined || limit === null) {
    return undefined
  }

  return delta < rounded(limit)
}

export type MeshState = {
  id: string
  loadCase: string
  mediumNodes?: number
  fineNodes?: number
  mediumStress?: number
  fineStress?: number
  delta?: number
  // Whether delta is below the limit. Nothing while a stress or the limit is missing.
  passed?: boolean
  // Every cell valid, load case exists in P4.1, nodes whole and fine > medium.
  isComplete: boolean
  // Complete and delta below limit.
  converged: boolean
}

const meshWithCases = (charter: JsonObject | undefined): TableField => {
  const options = ownRowOptions(
    [{ field: loadCasesTable.key, column: "id", describedBy: "part" }],
    charter ?? {}
  )

  return {
    ...meshStudyTable,
    columns: meshStudyTable.columns.map((column) =>
      column.type === "select" && column.key === "loadCase"
        ? { ...column, options }
        : column
    ),
  }
}

export function meshStates({ records, limits }: MeshParityWork): MeshState[] {
  const payload = records[MESH_PARITY]
  const limit = limits.mesh_change_limit
  const finished = finishedRows(meshWithCases(records[VV_CHARTER]), payload)

  return tableOf(payload, meshStudyTable.key).map((row, index) => {
    const mediumNodes = above0(row.mediumNodes)
    const fineNodes = above0(row.fineNodes)
    const mediumStress = above0(row.mediumStress)
    const fineStress = above0(row.fineStress)
    const delta = meshDeltaOf(mediumStress, fineStress)

    const passed =
      mediumNodes !== undefined && fineNodes !== undefined
        ? meshPasses(delta, limit)
        : undefined

    const nodesValid =
      isWholeAbove0(mediumNodes) &&
      isWholeAbove0(fineNodes) &&
      fineNodes > mediumNodes

    const isComplete =
      finished[index]! && nodesValid && delta !== undefined && limit !== null

    return {
      id: textIn(row, "id"),
      loadCase: textIn(row, "loadCase"),
      mediumNodes,
      fineNodes,
      mediumStress,
      fineStress,
      delta,
      passed,
      isComplete,
      converged: isComplete && passed === true,
    }
  })
}

// ---- Hand calculation parity ----

// |FEA - hand| / hand, as a percentage rounded to six decimals. Never divides by 0.
export function parityVarianceOf(
  handResult: number | undefined,
  feaResult: number | undefined
): number | undefined {
  if (
    handResult === undefined ||
    feaResult === undefined ||
    handResult <= 0 ||
    feaResult <= 0
  ) {
    return undefined
  }

  const variance = rounded(
    (Math.abs(feaResult - handResult) / handResult) * 100
  )

  return Number.isFinite(variance) ? variance : undefined
}

// Parity variance must be at most the limit.
export function parityPasses(
  variance: number | undefined,
  limit: number | null
): boolean | undefined {
  if (variance === undefined || limit === null) {
    return undefined
  }

  return variance <= rounded(limit)
}

export type ParityState = {
  id: string
  calculation: string
  unit: string
  handResult?: number
  isFactor: boolean
  feaResult?: number
  variance?: number
  // Whether variance is at most the limit. Nothing while a result is missing or 0.
  passed?: boolean
  // Every cell valid, picked calculation exists with a result > 0, and FEA > 0.
  isComplete: boolean
  // Complete and variance at most limit.
  agreed: boolean
}

const parityWithCalculations = (
  calculations: readonly Calculation[]
): TableField => {
  const options = calculations.flatMap(({ id, purpose }) =>
    id !== "" && purpose !== "" ? [describedOption(id, purpose)] : []
  )

  return {
    ...parityTable,
    columns: parityTable.columns.map((column) =>
      column.type === "select" && column.key === "calculation"
        ? { ...column, options }
        : column
    ),
  }
}

export function parityStates({
  records,
  limits,
}: MeshParityWork): ParityState[] {
  const payload = records[MESH_PARITY]
  const limit = limits.hand_calc_difference_limit
  const calculations = calculationsOf(payload)
  const byId = new Map(calculations.map((each) => [each.id, each]))
  const finished = finishedRows(parityWithCalculations(calculations), payload)

  return tableOf(payload, parityTable.key).map((row, index) => {
    const calculation = textIn(row, "calculation")
    const picked = byId.get(calculation)
    const handResult = picked?.result
    const feaResult = above0(row.feaResult)
    const variance = parityVarianceOf(handResult, feaResult)
    const passed = parityPasses(variance, limit)

    const isComplete =
      finished[index]! &&
      picked !== undefined &&
      handResult !== undefined &&
      handResult > 0 &&
      feaResult !== undefined &&
      variance !== undefined &&
      limit !== null

    return {
      id: textIn(row, "id"),
      calculation,
      unit: picked?.unit ?? "",
      handResult,
      isFactor: picked?.isFactor ?? false,
      feaResult,
      variance,
      passed,
      isComplete,
      agreed: isComplete && passed === true,
    }
  })
}

// ---- What the screen shows ----

const outOf = (rows: readonly boolean[]) =>
  `${rows.filter(Boolean).length} of ${rows.length}`

export const largestOf = (values: readonly (number | undefined)[]) => {
  const known = values.flatMap((value) => (value === undefined ? [] : [value]))

  return known.length === 0 ? undefined : Math.max(...known)
}

const shownOr = (
  value: number | undefined,
  words: (value: number) => string
) => (value === undefined ? NOTHING : words(value))

export function meshParityValues(
  values: JsonObject,
  around: MeshParityWork
): JsonObject {
  const work: MeshParityWork = {
    limits: around.limits,
    records: { ...around.records, [MESH_PARITY]: values },
  }

  const meshes = meshStates(work)
  const parities = parityStates(work)
  const meshLimit = around.limits.mesh_change_limit
  const parityLimit = around.limits.hand_calc_difference_limit

  return {
    meshStudy: meshes.map(({ delta, passed }) => ({
      delta: shownOr(delta, percentText),
      result:
        passed === undefined ? NOTHING : passed ? PASS : REFINE_MESH,
    })),
    meshesConverged: outOf(meshes.map(({ converged }) => converged)),
    largestDelta: shownOr(
      largestOf(meshes.map(({ delta }) => delta)),
      percentText
    ),
    meshLimit:
      meshLimit === null
        ? NOT_SET
        : `Below ${withUnit(meshLimitMeta, meshLimit)}`,
    parity: parities.map(({ unit, handResult, isFactor, variance, passed }) => ({
      unit: unit || NOTHING,
      handResult:
        handResult === undefined
          ? NOTHING
          : isFactor
            ? factorText(handResult)
            : resultText(handResult),
      variance: shownOr(variance, percentText),
      result:
        passed === undefined ? NOTHING : passed ? PASS : INVESTIGATE,
    })),
    parityPassed: outOf(parities.map(({ agreed }) => agreed)),
    largestVariance: shownOr(
      largestOf(parities.map(({ variance }) => variance)),
      percentText
    ),
    parityLimit:
      parityLimit === null
        ? NOT_SET
        : `At most ${withUnit(parityLimitMeta, parityLimit)}`,
  }
}

// ---- What is wrong beyond the cells' own rules ----

export const NOT_WHOLE = "Enter a whole number."

export const NOT_FINER = "Enter more nodes than the medium mesh."

export const NO_CALC_RESULT =
  "This calculation has no result to compare with. Pick another."

export function meshParityProblems(values: JsonObject): FieldError[] {
  const calculations = new Map(
    calculationsOf(values).map((each) => [each.id, each])
  )

  const meshProblems = tableOf(values, meshStudyTable.key).flatMap(
    (row, index): FieldError[] => {
      const medium = numberIn.parse(row.mediumNodes)
      const fine = numberIn.parse(row.fineNodes)
      const problems: FieldError[] = []

      if (medium !== undefined && !Number.isInteger(medium)) {
        problems.push({
          field: meshStudyTable.key,
          row: index,
          column: "mediumNodes",
          message: NOT_WHOLE,
        })
      }

      if (fine !== undefined && !Number.isInteger(fine)) {
        problems.push({
          field: meshStudyTable.key,
          row: index,
          column: "fineNodes",
          message: NOT_WHOLE,
        })
      } else if (
        medium !== undefined &&
        fine !== undefined &&
        fine <= medium
      ) {
        problems.push({
          field: meshStudyTable.key,
          row: index,
          column: "fineNodes",
          message: NOT_FINER,
        })
      }

      return problems
    }
  )

  const parityProblems = tableOf(values, parityTable.key).flatMap(
    (row, index): FieldError[] => {
      const picked = calculations.get(textIn(row, "calculation"))

      return picked !== undefined &&
        (picked.result === undefined || picked.result <= 0)
        ? [
            {
              field: parityTable.key,
              row: index,
              column: "calculation",
              message: NO_CALC_RESULT,
            },
          ]
        : []
    }
  )

  return [...meshProblems, ...parityProblems]
}
