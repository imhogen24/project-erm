import type { JsonObject } from "@imhogen/engine/db/schema"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { basisValue, drySolidsIn } from "@/lib/design-basis"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { namedProblem } from "@/lib/named-problem"
import {
  limitOf,
  numberText,
  rounded,
  startingLimits,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { DESIGN_BASIS } from "@/lib/tool-id"
import {
  CLOSED,
  EVAPORATED_WATER,
  INTERNAL,
  NO_STREAM_IN,
  NO_STREAM_OUT,
  PLANT_IN,
  PLANT_OUT,
  PRODUCT,
  RAW_MATERIAL,
  streamsTable,
  UNBALANCED,
} from "@/workbooks/03C/mass-balance-tables"
import { unitOperationsTable } from "@/workbooks/unit-operations"

// Pure calculations for P3.2 Mass Balance Streams: each stream's total flow and
// wet/dry moisture, overall plant conservation, unit-by-unit boundary closure, and
// comparison against P3.1's design basis. Called by the screen as it is typed, by
// CHK-03 and CHK-04, and by the later screens of phase 03C.

type Payload = JsonObject | undefined

const text = z.string().catch("")

const number = z.number()

const flowFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
})

const moistureFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

const errorFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

const cleanZero = (value: number) => {
  const fixed = rounded(value)

  return fixed === 0 ? 0 : fixed
}

export const flowText = (value: number): string =>
  flowFormat.format(cleanZero(value))

export const moistureText = (value: number | null): string =>
  value === null ? "-" : `${moistureFormat.format(cleanZero(value))}%`

export const errorText = (value: number | null): string =>
  value === null ? "-" : `${errorFormat.format(cleanZero(value))}%`

export const DEFAULT_CLOSURE_LIMIT =
  startingLimits.balance_closure_limit ?? 0.5

export const closureLimitOf = (limits: LimitsNow): number =>
  limits.balance_closure_limit ?? DEFAULT_CLOSURE_LIMIT

// A row described as "N/A" is not offered, matching describedRows in the engine.
export const isOffered = (option: string) => !/: n\/a$/i.test(option)

// P3.2's streams table with the unit options currently saved on P3.1, so a pick of
// a removed or unnamed unit counts as no answer in finishedRows.
export function withUnitOptions(
  table: TableField,
  p31Payload: Payload
): TableField {
  const units = ownRowOptions(
    [
      {
        field: unitOperationsTable.key,
        column: "id",
        describedBy: "name",
      },
    ],
    p31Payload ?? {}
  ).filter(isOffered)

  return {
    ...table,
    columns: table.columns.map((column) =>
      column.type === "select" && column.storesId
        ? { ...column, options: units }
        : column
    ),
  }
}

export type StreamMetrics = {
  total: number
  moistureWb: number | null
  moistureDb: number | null
}

// Total flow, wet-basis moisture (%) and dry-basis moisture (%) of one stream.
// Dry-basis moisture is null for pure water (dry solids = 0).
export function streamMetrics(drySolids: number, water: number): StreamMetrics {
  const total = rounded(drySolids + water)

  if (total <= 0) {
    return { total, moistureWb: null, moistureDb: null }
  }

  return {
    total,
    moistureWb: rounded((water / total) * 100),
    moistureDb: drySolids > 0 ? rounded((water / drySolids) * 100) : null,
  }
}

export type ComponentBalance = {
  inFlow: number
  outFlow: number
  // Percentage error (0..Infinity), or null when in is 0 and out is not.
  error: number | null
  isClosed: boolean
}

export function componentBalance(
  inFlow: number,
  outFlow: number,
  limit: number
): ComponentBalance {
  const inVal = cleanZero(inFlow)
  const outVal = cleanZero(outFlow)

  if (inVal === 0 && outVal === 0) {
    return { inFlow: 0, outFlow: 0, error: 0, isClosed: true }
  }

  if (inVal === 0) {
    return { inFlow: 0, outFlow: outVal, error: null, isClosed: false }
  }

  const error = rounded((Math.abs(outVal - inVal) / inVal) * 100)

  return {
    inFlow: inVal,
    outFlow: outVal,
    error,
    isClosed: error <= rounded(limit),
  }
}

export type ComponentFailure = {
  label: "dry solids" | "water" | "total mass"
  error: number | null
}

// The worst component that did not close: an unbounded error (in = 0, out > 0)
// comes first, then the highest percentage error.
export function worstComponentFailure(components: {
  drySolids: ComponentBalance
  water: ComponentBalance
  total: ComponentBalance
}): ComponentFailure | undefined {
  const entries: { label: ComponentFailure["label"]; balance: ComponentBalance }[] =
    [
      { label: "dry solids", balance: components.drySolids },
      { label: "water", balance: components.water },
      { label: "total mass", balance: components.total },
    ]

  const failed = entries.filter(({ balance }) => !balance.isClosed)

  if (failed.length === 0) {
    return undefined
  }

  const unbounded = failed.find(({ balance }) => balance.error === null)

  if (unbounded) {
    return { label: unbounded.label, error: null }
  }

  const worst = failed.reduce((best, each) =>
    (each.balance.error ?? 0) > (best.balance.error ?? 0) ? each : best
  )

  return { label: worst.label, error: worst.balance.error }
}

export function failureDetail({ label, error }: ComponentFailure): string {
  return error === null
    ? `${label} has no input`
    : `${label} is ${errorText(error)} off`
}

// What is wrong beyond the cells' own rules: negative flows, 0+0 flow, a stream
// entering and leaving the same unit, and a role that does not match the boundary.
export function massBalanceProblems(payload: Payload): FieldError[] {
  const rows = tableOf(payload, streamsTable.key)
  const errors: FieldError[] = []

  rows.forEach((row, index) => {
    const solids = number.safeParse(row.drySolids)
    const water = number.safeParse(row.water)

    if (solids.success && solids.data < 0) {
      errors.push({
        field: streamsTable.key,
        row: index,
        column: "drySolids",
        message: "Enter 0 or more.",
      })
    }

    if (water.success && water.data < 0) {
      errors.push({
        field: streamsTable.key,
        row: index,
        column: "water",
        message: "Enter 0 or more.",
      })
    }

    if (
      solids.success &&
      water.success &&
      solids.data === 0 &&
      water.data === 0
    ) {
      errors.push({
        field: streamsTable.key,
        row: index,
        column: "drySolids",
        message: "Enter a flow above 0.",
      })
    }

    const boundary = text.parse(row.boundary)
    const fromUnit = text.parse(row.fromUnit).trim()
    const toUnit = text.parse(row.toUnit).trim()

    if (boundary === INTERNAL && fromUnit !== "" && fromUnit === toUnit) {
      errors.push({
        field: streamsTable.key,
        row: index,
        column: "toUnit",
        message: "A stream cannot leave and enter the same unit.",
      })
    }

    const role = text.parse(row.role)

    if (role === RAW_MATERIAL && boundary !== "" && boundary !== PLANT_IN) {
      errors.push({
        field: streamsTable.key,
        row: index,
        column: "role",
        message: "Raw material enters the plant. Pick Plant IN or another role.",
      })
    }

    if (
      (role === PRODUCT || role === EVAPORATED_WATER) &&
      boundary !== "" &&
      boundary !== PLANT_OUT
    ) {
      errors.push({
        field: streamsTable.key,
        row: index,
        column: "role",
        message: "This leaves the plant. Pick Plant OUT or another role.",
      })
    }
  })

  return errors
}

export type CheckedStream = {
  id: string
  name: string
  boundary: string
  fromUnit: string
  toUnit: string
  role: string
  drySolids: number
  water: number
  total: number
  moistureWb: number | null
  moistureDb: number | null
  temperature: number | null
  notes: string
  isFinished: boolean
}

export function streamsOf(
  payload: Payload,
  p31Payload: Payload
): CheckedStream[] {
  const rows = tableOf(payload, streamsTable.key)
  const finished = finishedRows(withUnitOptions(streamsTable, p31Payload), payload)

  const wrong = new Set(
    massBalanceProblems(payload).flatMap(({ field, row }) =>
      field === streamsTable.key && row !== undefined ? [row] : []
    )
  )

  return rows.map((row, index) => {
    const solids = number.safeParse(row.drySolids)
    const water = number.safeParse(row.water)
    const temp = number.safeParse(row.temperature)

    const validFlows =
      solids.success && water.success && solids.data >= 0 && water.data >= 0

    const metrics = validFlows
      ? streamMetrics(solids.data, water.data)
      : { total: 0, moistureWb: null, moistureDb: null }

    return {
      id: text.parse(row.id),
      name: text.parse(row.name).trim(),
      boundary: text.parse(row.boundary),
      fromUnit: text.parse(row.fromUnit).trim(),
      toUnit: text.parse(row.toUnit).trim(),
      role: text.parse(row.role),
      drySolids: solids.success ? solids.data : 0,
      water: water.success ? water.data : 0,
      total: metrics.total,
      moistureWb: metrics.moistureWb,
      moistureDb: metrics.moistureDb,
      temperature: temp.success ? temp.data : null,
      notes: text.parse(row.notes).trim(),
      isFinished: finished[index] === true && !wrong.has(index),
    }
  })
}

export type PlantBalance = {
  hasStreams: boolean
  drySolids: ComponentBalance
  water: ComponentBalance
  total: ComponentBalance
  isClosed: boolean
  largestError: number | null
  worstFailure?: ComponentFailure
}

const sum = (values: readonly number[]) =>
  rounded(values.reduce((acc, each) => acc + each, 0))

export function plantBalance(
  streams: readonly CheckedStream[],
  limit: number
): PlantBalance {
  const finished = streams.filter((stream) => stream.isFinished)
  const plantIn = finished.filter((stream) => stream.boundary === PLANT_IN)
  const plantOut = finished.filter((stream) => stream.boundary === PLANT_OUT)
  const hasStreams = plantIn.length > 0 || plantOut.length > 0

  const drySolids = componentBalance(
    sum(plantIn.map((stream) => stream.drySolids)),
    sum(plantOut.map((stream) => stream.drySolids)),
    limit
  )

  const water = componentBalance(
    sum(plantIn.map((stream) => stream.water)),
    sum(plantOut.map((stream) => stream.water)),
    limit
  )

  const total = componentBalance(
    sum(plantIn.map((stream) => stream.total)),
    sum(plantOut.map((stream) => stream.total)),
    limit
  )

  const isClosed =
    hasStreams && drySolids.isClosed && water.isClosed && total.isClosed

  const errors = [drySolids.error, water.error, total.error]

  const largestError =
    !hasStreams || errors.some((each) => each === null)
      ? null
      : Math.max(...errors.map((each) => each ?? 0))

  return {
    hasStreams,
    drySolids,
    water,
    total,
    isClosed,
    largestError,
    worstFailure: hasStreams
      ? worstComponentFailure({ drySolids, water, total })
      : undefined,
  }
}

export type UnitGate =
  | typeof CLOSED
  | typeof UNBALANCED
  | typeof NO_STREAM_IN
  | typeof NO_STREAM_OUT

export type UnitBalance = {
  unitId: string
  unitOperation: string
  inputStreams: string[]
  outputStreams: string[]
  massIn: number
  massOut: number
  delta: number
  drySolids: ComponentBalance
  water: ComponentBalance
  total: ComponentBalance
  gate: UnitGate
  // Largest component error when the unit has streams both in and out, null when
  // an error is unbounded, undefined when a side has no stream.
  maxError: number | null | undefined
  worstFailure?: ComponentFailure
}

export function unitBalances(
  streams: readonly CheckedStream[],
  p31Payload: Payload,
  limit: number
): UnitBalance[] {
  const finished = streams.filter((stream) => stream.isFinished)
  const units = tableOf(p31Payload, unitOperationsTable.key)
  const into = Map.groupBy(finished, ({ toUnit }) => toUnit)
  const outOf = Map.groupBy(finished, ({ fromUnit }) => fromUnit)

  return units.flatMap((unit): UnitBalance[] => {
    const unitId = text.parse(unit.id).trim()

    if (unitId === "") {
      return []
    }

    const unitOperation = text.parse(unit.name).trim() || "-"
    const inputs = into.get(unitId) ?? []
    const outputs = outOf.get(unitId) ?? []

    const drySolids = componentBalance(
      sum(inputs.map((stream) => stream.drySolids)),
      sum(outputs.map((stream) => stream.drySolids)),
      limit
    )

    const water = componentBalance(
      sum(inputs.map((stream) => stream.water)),
      sum(outputs.map((stream) => stream.water)),
      limit
    )

    const total = componentBalance(
      sum(inputs.map((stream) => stream.total)),
      sum(outputs.map((stream) => stream.total)),
      limit
    )

    const massIn = total.inFlow
    const massOut = total.outFlow
    const delta = cleanZero(massOut - massIn)

    let gate: UnitGate

    if (inputs.length === 0) {
      gate = NO_STREAM_IN
    } else if (outputs.length === 0) {
      gate = NO_STREAM_OUT
    } else if (drySolids.isClosed && water.isClosed && total.isClosed) {
      gate = CLOSED
    } else {
      gate = UNBALANCED
    }

    const hasBoth = inputs.length > 0 && outputs.length > 0
    const errors = [drySolids.error, water.error, total.error]

    const maxError = !hasBoth
      ? undefined
      : errors.some((each) => each === null)
        ? null
        : Math.max(...errors.map((each) => each ?? 0))

    return [
      {
        unitId,
        unitOperation,
        inputStreams: inputs.map((stream) => stream.id),
        outputStreams: outputs.map((stream) => stream.id),
        massIn,
        massOut,
        delta,
        drySolids,
        water,
        total,
        gate,
        maxError,
        worstFailure:
          gate === UNBALANCED
            ? worstComponentFailure({ drySolids, water, total })
            : undefined,
      },
    ]
  })
}

export function largestUnitErrorOf(
  units: readonly UnitBalance[]
): number | null {
  const checked = units.filter((unit) => unit.maxError !== undefined)

  if (checked.length === 0 || checked.some((unit) => unit.maxError === null)) {
    return null
  }

  return Math.max(...checked.map((unit) => unit.maxError ?? 0))
}

export type BasisMatch = {
  rawTotal: number | null
  rawSolids: number | null
  productMoistureWb: number | null
  problems: string[]
}

// Compares finished Raw material and Product streams against P3.1's design basis
// (PDB-01 feed rate, dry solids in from PDB-01 & PDB-02, and PDB-03 product moisture).
// Missing-role checks look across all streams so an unfinished Raw material or
// Product stream is named as incomplete rather than missing.
export function basisMatch(
  streams: readonly CheckedStream[],
  p31Payload: Payload,
  limit: number
): BasisMatch {
  const numbered = streams.map((stream, index) => ({
    stream,
    label: stream.id || `row ${index + 1}`,
  }))

  const allRaw = numbered.filter(({ stream }) => stream.role === RAW_MATERIAL)
  const allProduct = numbered.filter(({ stream }) => stream.role === PRODUCT)

  const raw = allRaw.flatMap(({ stream }) =>
    stream.isFinished ? [stream] : []
  )

  const product = allProduct.flatMap(({ stream }) =>
    stream.isFinished ? [stream] : []
  )

  const rawTotal = raw.length > 0 ? sum(raw.map((each) => each.total)) : null

  const rawSolids =
    raw.length > 0 ? sum(raw.map((each) => each.drySolids)) : null

  const productTotal = sum(product.map((each) => each.total))
  const productWater = sum(product.map((each) => each.water))

  const productMoistureWb =
    product.length > 0 && productTotal > 0
      ? rounded((productWater / productTotal) * 100)
      : null

  const pdb01 = basisValue(p31Payload, "PDB-01")
  const pdb02 = basisValue(p31Payload, "PDB-02")
  const pdb03 = basisValue(p31Payload, "PDB-03")
  const expectedSolids = drySolidsIn(p31Payload)

  const problems: string[] = []

  if (
    pdb01 === undefined ||
    pdb02 === undefined ||
    pdb03 === undefined ||
    expectedSolids === undefined
  ) {
    problems.push("The design basis is not complete.")
  }

  if (allRaw.length === 0) {
    problems.push("No stream has the role Raw material.")
  }

  if (allProduct.length === 0) {
    problems.push("No stream has the role Product.")
  }

  const unfinishedRoles = [
    ...(allRaw.length > 0 && raw.length === 0
      ? allRaw.map(({ label }) => label)
      : []),
    ...(allProduct.length > 0 && product.length === 0
      ? allProduct.map(({ label }) => label)
      : []),
  ]

  const roleIncomplete = namedProblem("Not complete", unfinishedRoles).problem

  if (roleIncomplete) {
    problems.push(roleIncomplete)
  }

  if (
    pdb01 !== undefined &&
    rawTotal !== null &&
    !componentBalance(pdb01, rawTotal, limit).isClosed
  ) {
    problems.push(
      `The raw material streams carry ${flowText(rawTotal)} kg/hr. The design basis says ${flowText(pdb01)}.`
    )
  }

  if (
    expectedSolids !== undefined &&
    rawSolids !== null &&
    !componentBalance(expectedSolids, rawSolids, limit).isClosed
  ) {
    problems.push(
      `The raw material streams hold ${flowText(rawSolids)} kg/hr of dry solids. The design basis gives ${flowText(expectedSolids)}. Check wet and dry basis.`
    )
  }

  if (
    pdb03 !== undefined &&
    productMoistureWb !== null &&
    productMoistureWb > rounded(pdb03)
  ) {
    const target = rounded(pdb03)

    // When 1-decimal rounding would display the target itself (e.g. 12.014% as
    // 12.0%), show up to 3 decimals (or 6 if still equal) so the team sees why.
    const shownMoisture =
      Number(productMoistureWb.toFixed(1)) > target
        ? moistureText(productMoistureWb)
        : Number(productMoistureWb.toFixed(3)) > target
          ? `${flowText(productMoistureWb)}%`
          : `${numberText(productMoistureWb)}%`

    problems.push(
      `The product has ${shownMoisture} moisture, above the target of ${flowText(pdb03)}%.`
    )
  }

  return { rawTotal, rawSolids, productMoistureWb, problems }
}

// Worked-out cells, read-only closure tables and totals for P3.2 as it is typed.
export function massBalanceValues(
  payload: JsonObject,
  around: Around
): JsonObject {
  const p31 = around.records[DESIGN_BASIS]
  const limit = closureLimitOf(around.limits)
  const limitText = withUnit(limitOf("balance_closure_limit"), limit)

  const rawRows = tableOf(payload, streamsTable.key)

  const streamCells = rawRows.map((row) => {
    const solids = number.safeParse(row.drySolids)
    const water = number.safeParse(row.water)

    if (
      !solids.success ||
      !water.success ||
      solids.data < 0 ||
      water.data < 0
    ) {
      return { totalFlow: "-", moistureWb: "-", moistureDb: "-" }
    }

    const metrics = streamMetrics(solids.data, water.data)

    return {
      totalFlow: flowText(metrics.total),
      moistureWb: moistureText(metrics.moistureWb),
      moistureDb: moistureText(metrics.moistureDb),
    }
  })

  const streams = streamsOf(payload, p31)
  const plant = plantBalance(streams, limit)
  const units = unitBalances(streams, p31, limit)

  const plantRow = (material: string, balance: ComponentBalance) => ({
    material,
    plantIn: flowText(balance.inFlow),
    plantOut: flowText(balance.outFlow),
    error: plant.hasStreams ? errorText(balance.error) : "-",
    limit: limitText,
    result: !plant.hasStreams ? "-" : balance.isClosed ? CLOSED : UNBALANCED,
  })

  const plantClosure = [
    plantRow("Dry solids", plant.drySolids),
    plantRow("Water", plant.water),
    plantRow("Total mass", plant.total),
  ]

  const unitClosures = units.map((unit) => {
    const noStreams =
      unit.inputStreams.length === 0 && unit.outputStreams.length === 0

    return {
      unitId: unit.unitId,
      unitOperation: unit.unitOperation,
      inputStreams: unit.inputStreams.join(", ") || "-",
      outputStreams: unit.outputStreams.join(", ") || "-",
      massIn: flowText(unit.massIn),
      massOut: flowText(unit.massOut),
      delta: flowText(unit.delta),
      drySolidsError: noStreams ? "-" : errorText(unit.drySolids.error),
      waterError: noStreams ? "-" : errorText(unit.water.error),
      totalError: noStreams ? "-" : errorText(unit.total.error),
      unitGate: unit.gate,
    }
  })

  const closedUnits = units.filter((unit) => unit.gate === CLOSED).length
  const largestUnit = largestUnitErrorOf(units)

  return {
    streams: streamCells,
    plantClosure,
    unitClosures,
    unitsClosed: `${closedUnits} of ${units.length}`,
    largestUnitError: errorText(largestUnit),
    largestPlantError: errorText(plant.largestError),
  }
}
