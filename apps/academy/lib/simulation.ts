import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import {
  ABOVE_ZERO,
  factorText,
  resultText,
  ZERO_OR_MORE,
} from "@/lib/calculations"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import { limitOf, NOT_SET, rounded, withUnit } from "@/lib/project-limits"
import { FEA_RESULTS, VV_CHARTER } from "@/lib/tool-id"
import {
  CLOSED,
  FAIL,
  NOTHING,
  PASS,
  vibrationMethods,
  YES,
} from "@/workbooks/02D/lists"
import {
  hotspotsTable,
  loadCasesTable,
  materialsTable,
} from "@/workbooks/02D/tables"

// The hotspots of P4.3, for the workbooks that read them.
export const HOTSPOTS = hotspotsTable.key

// The sums and rules of V&V Charter & BCs (02D-P4.1) and FEA Results & Opt (02D-P4.3):
// on the page as it is typed, on the server, in the checks of the phase and in later
// phases. All are pure functions of the saved answers and the project's limits.

export type SimulationWork = Pick<GateWork, "records" | "limits">

const numberIn = z.number().optional().catch(undefined)

const text = z.string().catch("")

const textIn = (row: JsonObject | undefined, key: string) =>
  text.parse(row?.[key]).trim()

const above0 = (value: JsonObject[string] | undefined) => {
  const number = numberIn.parse(value)

  return number !== undefined && number > 0 ? number : undefined
}

const zeroOrMore = (value: JsonObject[string] | undefined) => {
  const number = numberIn.parse(value)

  return number !== undefined && number >= 0 ? number : undefined
}

const isPoisson = (value: JsonObject[string] | undefined) => {
  const number = above0(value)

  return number !== undefined && number < 0.5
}

// One number over another, or nothing while either is missing.
function quotient(over: number | undefined, under: number | undefined) {
  if (over === undefined || under === undefined) {
    return undefined
  }

  const result = rounded(over / under)

  return Number.isFinite(result) ? result : undefined
}

const byId = (rows: readonly JsonObject[]) =>
  new Map(rows.map((row) => [textIn(row, "id"), row]))

// ---- P4.1 ----

// Yield over target factor: the stress a material may see.
export const allowableOf = (row: JsonObject) =>
  quotient(above0(row.yield), above0(row.targetFactor))

export type MaterialState = {
  id: string
  // Every answer is there and in its range, and Locked? says Yes.
  isLocked: boolean
  // The target factor is below the project's minimum.
  isTargetLow: boolean
}

const isTargetLow = (
  { targetFactor }: JsonObject,
  { min_safety_factor: minimum }: SimulationWork["limits"]
) => {
  const target = numberIn.parse(targetFactor)

  return (
    target !== undefined &&
    minimum !== null &&
    rounded(target) < rounded(minimum)
  )
}

export function materialStates({
  records,
  limits,
}: SimulationWork): MaterialState[] {
  const charter = records[VV_CHARTER]
  const finished = finishedRows(materialsTable, charter)

  return tableOf(charter, materialsTable.key).map((row, index) => ({
    id: textIn(row, "id"),
    isLocked:
      finished[index]! &&
      above0(row.elastic) !== undefined &&
      isPoisson(row.poisson) &&
      allowableOf(row) !== undefined &&
      row.locked === YES,
    isTargetLow: isTargetLow(row, limits),
  }))
}

// The load cases as a check reads them. It has no records of an earlier phase, so any
// pick in Loads Covered is an answer there, and the engine refuses a removed load as the
// phase is submitted.
const casesAsChecked: TableField = {
  ...loadCasesTable,
  columns: loadCasesTable.columns.map((column) =>
    column.key === "loads"
      ? { key: column.key, label: column.label, type: "text", required: true }
      : column
  ),
}

const methodsOf = (row: JsonObject) => picksOf(textIn(row, "methods"))

const vibrates = (row: JsonObject) =>
  methodsOf(row).some((method) => vibrationMethods.includes(method))

export type LoadCaseState = {
  id: string
  isDeFeatured: boolean
  isLocked: boolean
  // It has Modal or Harmonic.
  vibrates: boolean
}

// Each load case and what is settled of it. An unfinished one is neither de-featured nor
// locked.
export function loadCaseStates(
  records: SimulationWork["records"]
): LoadCaseState[] {
  const charter = records[VV_CHARTER]
  const finished = finishedRows(casesAsChecked, charter)

  return tableOf(charter, loadCasesTable.key).map((row, index) => {
    const isFinished =
      finished[index]! && above0(row.maxDeflection) !== undefined

    return {
      id: textIn(row, "id"),
      isDeFeatured: isFinished && row.deFeatured === YES,
      isLocked: isFinished && row.bcsLocked === YES,
      vibrates: vibrates(row),
    }
  })
}

// ---- P4.3 ----

export type CaseResult = {
  // SIM-05 and the part it is about.
  id: string
  part: string
  methods: string[]
  // The ID of its material on P4.1.
  material: string
  stress?: number
  yield?: number
  // Yield over peak stress.
  factor?: number
  // The least it may be: the project's minimum, or its material's target if that is more.
  neededFactor?: number
  deflection?: number
  allowedDeflection?: number
  mode?: number
  // Whether the first mode counts: the case has Modal or Harmonic.
  vibrates: boolean
  // Nothing while a number is missing.
  passed?: boolean
  // Why it does not pass: "SIM-01 bends 0.51 mm, more than 0.5 mm".
  reasons: string[]
}

const factorLimit = limitOf("min_safety_factor")

const modeLimit = limitOf("min_first_mode")

// A number as it was typed, without what adding up decimals leaves behind.
const asTyped = (value: number) => String(rounded(value))

function judged(
  found: Omit<CaseResult, "passed" | "reasons">,
  leastMode: number | null
): Pick<CaseResult, "passed" | "reasons"> {
  const { id, factor, neededFactor, deflection, allowedDeflection, mode } =
    found

  if (
    factor === undefined ||
    neededFactor === undefined ||
    deflection === undefined ||
    allowedDeflection === undefined ||
    found.methods.length === 0 ||
    (found.vibrates && (mode === undefined || leastMode === null))
  ) {
    return { reasons: [] }
  }

  const isModeLow =
    found.vibrates &&
    mode !== undefined &&
    leastMode !== null &&
    rounded(mode) < rounded(leastMode)

  const reasons = [
    ...(factor < rounded(neededFactor)
      ? [
          `${id} has a safety factor of ${factorText(factor)}, below ${withUnit(factorLimit, neededFactor)}`,
        ]
      : []),
    ...(rounded(deflection) > rounded(allowedDeflection)
      ? [
          `${id} bends ${asTyped(deflection)} mm, more than ${asTyped(allowedDeflection)} mm`,
        ]
      : []),
    ...(isModeLow
      ? [
          `${id} has a first mode of ${asTyped(mode)} Hz, below ${withUnit(modeLimit, leastMode)}`,
        ]
      : []),
  ]

  return { passed: reasons.length === 0, reasons }
}

// Each load case of P4.1, in its order, with what P4.3 holds for it and whether it
// passes. Later phases read the simulation from here.
export function caseResultsOf({
  records,
  limits: { min_safety_factor: leastFactor, min_first_mode: leastMode },
}: SimulationWork): CaseResult[] {
  const charter = records[VV_CHARTER]
  const materials = byId(tableOf(charter, materialsTable.key))
  const results = byId(tableOf(records[FEA_RESULTS], "results"))

  return tableOf(charter, loadCasesTable.key).map((row) => {
    const id = textIn(row, "id")
    const typed = results.get(id)
    const material = materials.get(textIn(row, "material"))
    const target = above0(material?.targetFactor)
    const stress = above0(typed?.stress)
    const strength = above0(material?.yield)

    const found = {
      id,
      part: textIn(row, "part"),
      methods: methodsOf(row),
      material: textIn(row, "material"),
      stress,
      yield: strength,
      factor: quotient(strength, stress),
      neededFactor:
        target === undefined || leastFactor === null
          ? undefined
          : Math.max(target, leastFactor),
      deflection: zeroOrMore(typed?.deflection),
      allowedDeflection: above0(row.maxDeflection),
      mode: above0(typed?.mode),
      vibrates: vibrates(row),
    }

    return { ...found, ...judged(found, leastMode) }
  })
}

export const lowestFactorOf = (cases: readonly CaseResult[]) => {
  const factors = cases.flatMap(({ factor }) => factor ?? [])

  return factors.length === 0 ? undefined : Math.min(...factors)
}

export type Hotspot = {
  id: string
  // The ID of its load case, such as SIM-05.
  loadCase: string
  hotspot: string
  // The root cause and what was changed.
  change: string
  owners: string[]
  status: string
  factorBefore?: number
  // Those of its load case now.
  factorAfter?: number
  modeAfter?: number
  // Every answer is there, it says Closed — Pass, and its load case passes.
  isClosed: boolean
}

// The hotspots with the load cases P4.1 has now in the list of their column, so a pick
// of a removed one is no answer.
const hotspotsWithCases = (charter: JsonObject | undefined): TableField => {
  const options = ownRowOptions(
    [{ field: loadCasesTable.key, column: "id", describedBy: "part" }],
    charter ?? {}
  )

  return {
    ...hotspotsTable,
    columns: hotspotsTable.columns.map((column) =>
      column.type === "select" && column.key === "loadCase"
        ? { ...column, options }
        : column
    ),
  }
}

// Each weak spot with its change and its status. Later phases read them from here.
export function hotspotsOf(work: SimulationWork): Hotspot[] {
  const { records } = work
  const payload = records[FEA_RESULTS]
  const cases = new Map(caseResultsOf(work).map((each) => [each.id, each]))
  const finished = finishedRows(hotspotsWithCases(records[VV_CHARTER]), payload)

  return tableOf(payload, hotspotsTable.key).map((row, index) => {
    const loadCase = textIn(row, "loadCase")
    const after = cases.get(loadCase)
    const factorBefore = above0(row.factorBefore)
    const status = textIn(row, "status")

    return {
      id: textIn(row, "id"),
      loadCase,
      hotspot: textIn(row, "hotspot"),
      change: textIn(row, "change"),
      owners: picksOf(textIn(row, "owner")),
      status,
      factorBefore,
      factorAfter: after?.factor,
      modeAfter: after?.mode,
      isClosed:
        finished[index]! &&
        factorBefore !== undefined &&
        status === CLOSED &&
        after?.passed === true,
    }
  })
}

// ---- What the screens show ----

const outOf = (rows: readonly boolean[]) =>
  `${rows.filter(Boolean).length} of ${rows.length}`

const shownOr = (value: number | undefined, words: (value: number) => string) =>
  value === undefined ? NOTHING : words(value)

const least = (values: readonly number[]) =>
  values.length === 0 ? undefined : Math.min(...values)

const most = (values: readonly number[]) =>
  values.length === 0 ? undefined : Math.max(...values)

const resultWord = (passed: boolean | undefined) =>
  passed === undefined ? NOTHING : passed ? PASS : FAIL

export const isMaterialReady = (state: MaterialState) =>
  state.isLocked && !state.isTargetLow

// The work with a screen's answers as they are typed now.
const withScreen = (
  { records, limits }: SimulationWork,
  toolId: string,
  values: JsonObject
): SimulationWork => ({ limits, records: { ...records, [toolId]: values } })

export function charterValues(
  values: JsonObject,
  around: SimulationWork
): JsonObject {
  const work = withScreen(around, VV_CHARTER, values)
  const materials = tableOf(values, materialsTable.key)
  const cases = loadCaseStates(work.records)

  return {
    materials: materials.map((row) => ({
      allowable: shownOr(allowableOf(row), resultText),
    })),
    materialsLocked: outOf(materialStates(work).map(isMaterialReady)),
    lowestYield: shownOr(
      least(materials.flatMap((row) => above0(row.yield) ?? [])),
      (value) => `${asTyped(value)} MPa`
    ),
    lowestTarget: shownOr(
      least(materials.flatMap((row) => above0(row.targetFactor) ?? [])),
      factorText
    ),
    casesDeFeatured: outOf(cases.map(({ isDeFeatured }) => isDeFeatured)),
    casesLocked: outOf(cases.map(({ isLocked }) => isLocked)),
  }
}

export const passedText = (cases: readonly CaseResult[]) =>
  outOf(cases.map(({ passed }) => passed === true))

export const closedText = (hotspots: readonly Hotspot[]) =>
  outOf(hotspots.map(({ isClosed }) => isClosed))

export function resultValues(
  values: JsonObject,
  around: SimulationWork
): JsonObject {
  const work = withScreen(around, FEA_RESULTS, values)
  const cases = caseResultsOf(work)
  const found = new Map(cases.map((each) => [each.id, each]))
  const hotspots = hotspotsOf(work)

  return {
    results: tableOf(values, "results").map((row): JsonObject => {
      const each = found.get(textIn(row, "id"))

      return {
        part: each?.part ?? "",
        yield: shownOr(each?.yield, asTyped),
        factor: shownOr(each?.factor, factorText),
        allowed: shownOr(each?.allowedDeflection, asTyped),
        result: resultWord(each?.passed),
      }
    }),
    casesPassed: passedText(cases),
    lowestFactor: shownOr(lowestFactorOf(cases), factorText),
    largestDeflection: shownOr(
      most(cases.flatMap(({ deflection }) => deflection ?? [])),
      (value) => `${asTyped(value)} mm`
    ),
    lowestMode: shownOr(
      least(cases.flatMap(({ mode }) => mode ?? [])),
      (value) => `${asTyped(value)} Hz`
    ),
    hotspots: hotspots.map(({ factorAfter, modeAfter }) => ({
      factorAfter: shownOr(factorAfter, factorText),
      modeAfter: shownOr(modeAfter, asTyped),
    })),
    hotspotsClosed: closedText(hotspots),
    hotspotsOpen: String(hotspots.filter(({ isClosed }) => !isClosed).length),
  }
}

// ---- What is wrong beyond the cells' own rules ----

export const WRONG_POISSON = "Enter a number above 0 and below 0.5."

export const NO_FIRST_MODE = "Enter the first mode."

export const notPassedYet = (id: string) => `${id} does not pass yet.`

type CellProblem = { column: string; message: string }

const inRow =
  (field: string, row: number) =>
  (problem: CellProblem): FieldError => ({ field, row, ...problem })

// An empty cell is the required cell's to report.
const notAbove0 = (row: JsonObject, columns: readonly string[]) =>
  columns.flatMap((column): CellProblem[] =>
    (numberIn.parse(row[column]) ?? 1) > 0
      ? []
      : [{ column, message: ABOVE_ZERO }]
  )

export function charterProblems(
  values: JsonObject,
  { limits }: Pick<SimulationWork, "limits">
): FieldError[] {
  const minimum = limits.min_safety_factor

  const least = minimum === null ? NOT_SET : withUnit(factorLimit, minimum)

  return [
    ...tableOf(values, materialsTable.key).flatMap((row, index) =>
      [
        ...notAbove0(row, ["elastic", "yield"]),
        ...(numberIn.parse(row.poisson) === undefined || isPoisson(row.poisson)
          ? []
          : [{ column: "poisson", message: WRONG_POISSON }]),
        ...(isTargetLow(row, limits)
          ? [{ column: "targetFactor", message: `Enter ${least} or more.` }]
          : []),
      ].map(inRow(materialsTable.key, index))
    ),
    ...tableOf(values, loadCasesTable.key).flatMap((row, index) =>
      notAbove0(row, ["maxDeflection"]).map(inRow(loadCasesTable.key, index))
    ),
  ]
}

export function resultProblems(
  values: JsonObject,
  around: SimulationWork
): FieldError[] {
  const cases = new Map(
    caseResultsOf(withScreen(around, FEA_RESULTS, values)).map((each) => [
      each.id,
      each,
    ])
  )

  return [
    ...tableOf(values, "results").flatMap((row, index) =>
      [
        ...notAbove0(row, ["stress", "mode"]),
        ...((numberIn.parse(row.deflection) ?? 0) < 0
          ? [{ column: "deflection", message: ZERO_OR_MORE }]
          : []),
        ...(cases.get(textIn(row, "id"))?.vibrates &&
        numberIn.parse(row.mode) === undefined
          ? [{ column: "mode", message: NO_FIRST_MODE }]
          : []),
      ].map(inRow("results", index))
    ),
    ...tableOf(values, hotspotsTable.key).flatMap((row, index) => {
      const picked = cases.get(textIn(row, "loadCase"))

      return [
        ...notAbove0(row, ["factorBefore"]),
        ...(row.status === CLOSED && picked && picked.passed !== true
          ? [{ column: "status", message: notPassedYet(picked.id) }]
          : []),
      ].map(inRow(hotspotsTable.key, index))
    }),
  ]
}
