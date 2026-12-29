import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { basisValue } from "@/lib/design-basis"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import {
  closureLimitOf,
  errorText,
  flowText,
  moistureText,
  streamsOf,
  type CheckedStream,
} from "@/lib/mass-balance"
import { rounded, startingLimits, type LimitsNow } from "@/lib/project-limits"
import { DESIGN_BASIS, MASS_BALANCE } from "@/lib/tool-id"
import {
  energyBalancesTable,
  PEAK_CASE_ID,
  seasonalFactorRows,
  seasonalFactorsTable,
  TURNDOWN_CASE_ID,
} from "@/workbooks/03C/energy-tables"
import {
  CLOSED,
  EVAPORATED_WATER,
  PRODUCT,
  RAW_MATERIAL,
  UNBALANCED,
} from "@/workbooks/03C/mass-balance-tables"
import { unitOperationsTable } from "@/workbooks/unit-operations"

// Pure calculations for P3.3 Energy & Sensitivity: unit-by-unit and plant energy
// closure, evaporation latent heat & ambient heat loss verification, and seasonal
// feedstock sensitivity cases. Shared by the screen as it is typed, CHK-05 to CHK-07,
// P3.4 MEB Summary, and approvedLine for later phases.

type Payload = JsonObject | undefined

const text = z.string().catch("")

const number = z.number().refine(Number.isFinite)

// Latent heat of vaporization of water at 100 °C (kJ/kg) and seconds per hour.
export const WATER_LATENT_HEAT_KJ_KG = 2257

const SECONDS_PER_HOUR = 3600

export const DEFAULT_SEASONAL_MARGIN = startingLimits.seasonal_margin ?? 15

export const seasonalMarginOf = (limits: LimitsNow): number =>
  limits.seasonal_margin ?? DEFAULT_SEASONAL_MARGIN

const cleanZero = (value: number) => {
  const fixed = rounded(value)

  return fixed === 0 ? 0 : fixed
}

const oneDecimalFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export const oneDecimalText = (value: number | null): string =>
  value === null ? "-" : oneDecimalFormat.format(cleanZero(value))

export const kwText = (value: number | null): string =>
  value === null ? "-" : `${flowText(value)} kW`

export const leastHeatText = (value: number | null): string =>
  value === null ? "-" : `${oneDecimalText(value)} kW`

const sum = (values: readonly number[]) =>
  cleanZero(values.reduce((acc, each) => acc + each, 0))

// Minimum thermal power (kW) required to evaporate a flow of water (kg/hr).
export const evaporationHeat = (waterKgHr: number): number =>
  cleanZero((waterKgHr * WATER_LATENT_HEAT_KJ_KG) / SECONDS_PER_HOUR)

export type EnergyClosure = {
  totalIn: number
  totalOut: number
  // Percentage error (0..Infinity), or null when total in is 0 and total out > 0.
  error: number | null
  isClosed: boolean
}

export function energyClosure(
  electricalIn: number,
  thermalIn: number,
  usefulDuty: number,
  loss: number,
  limit: number
): EnergyClosure {
  const totalIn = cleanZero(electricalIn + thermalIn)
  const totalOut = cleanZero(usefulDuty + loss)

  if (totalIn === 0 && totalOut === 0) {
    return { totalIn: 0, totalOut: 0, error: 0, isClosed: true }
  }

  if (totalIn === 0) {
    return { totalIn: 0, totalOut, error: null, isClosed: false }
  }

  const error = cleanZero((Math.abs(totalOut - totalIn) / totalIn) * 100)

  return {
    totalIn,
    totalOut,
    error,
    isClosed: error <= rounded(limit),
  }
}

export const energyMessages = {
  power: "Enter 0 or more.",
  turndownLoad: "Enter a number above 0, up to 100.",
  factorAboveZero: "Enter a number above 0.",
  turndownFactor:
    "At turn-down a load is not more than nominal. Enter 1 or less.",
  moisture: "Enter 0 or more, and less than 100.",
} as const

const POWER_COLUMNS = [
  "electricalIn",
  "thermalIn",
  "usefulDuty",
  "loss",
] as const

const FACTOR_COLUMNS = [
  "evapFactor",
  "thermalFactor",
  "electricalFactor",
  "productFactor",
] as const

const factorRowsOf = (payload: Payload): JsonObject[] => {
  const saved = tableOf(payload, seasonalFactorsTable.key)

  return seasonalFactorRows.map((fixed, index) => ({
    ...saved[index],
    ...fixed,
  }))
}

export function energyBalanceProblems(payload: Payload): FieldError[] {
  const errors: FieldError[] = []

  tableOf(payload, energyBalancesTable.key).forEach((row, index) => {
    for (const column of POWER_COLUMNS) {
      const parsed = number.safeParse(row[column])

      if (parsed.success && parsed.data < 0) {
        errors.push({
          field: energyBalancesTable.key,
          row: index,
          column,
          message: energyMessages.power,
        })
      }
    }
  })

  const turndown = number.safeParse(payload?.turndownLoad)

  if (turndown.success && (turndown.data <= 0 || turndown.data > 100)) {
    errors.push({
      field: "turndownLoad",
      message: energyMessages.turndownLoad,
    })
  }

  factorRowsOf(payload).forEach((row, index) => {
    const moisture = number.safeParse(row.feedMoisture)

    if (moisture.success && (moisture.data < 0 || moisture.data >= 100)) {
      errors.push({
        field: seasonalFactorsTable.key,
        row: index,
        column: "feedMoisture",
        message: energyMessages.moisture,
      })
    }

    const isTurndown = row.id === TURNDOWN_CASE_ID

    for (const column of FACTOR_COLUMNS) {
      const parsed = number.safeParse(row[column])

      if (!parsed.success) {
        continue
      }

      if (parsed.data <= 0) {
        errors.push({
          field: seasonalFactorsTable.key,
          row: index,
          column,
          message: energyMessages.factorAboveZero,
        })
      } else if (isTurndown && parsed.data > 1) {
        errors.push({
          field: seasonalFactorsTable.key,
          row: index,
          column,
          message: energyMessages.turndownFactor,
        })
      }
    }
  })

  return errors
}

const nonNegative = (value: JsonValue | undefined): number | null => {
  const parsed = number.safeParse(value)

  return parsed.success && parsed.data >= 0 ? parsed.data : null
}

export type UnitEnergy = {
  unitId: string
  unitOperation: string
  electricalIn: number | null
  thermalIn: number | null
  totalIn: number | null
  usefulDuty: number | null
  loss: number | null
  closureError: number | null
  isComplete: boolean
  isClosed: boolean
  gate: typeof CLOSED | typeof UNBALANCED | null
  evapWater: number
  minEvapHeat: number
}

// What a unit that evaporates water lacks in heat, or nothing. Only for a complete unit.
export const evaporationShortfall = ({
  unitId,
  evapWater,
  usefulDuty,
  minEvapHeat,
  isComplete,
}: UnitEnergy): string | undefined =>
  isComplete &&
  evapWater > 0 &&
  usefulDuty !== null &&
  rounded(usefulDuty) < minEvapHeat
    ? `${unitId} needs at least ${oneDecimalText(minEvapHeat)} kW to evaporate its water, and has ${flowText(usefulDuty)}.`
    : undefined

export type PlantEnergy = {
  hasComplete: boolean
  electricalIn: number | null
  thermalIn: number | null
  totalIn: number | null
  usefulDuty: number | null
  loss: number | null
  error: number | null
  isClosed: boolean
  closedUnits: number
  totalUnits: number
}

export type EnergyBalanceSummary = {
  units: UnitEnergy[]
  plant: PlantEnergy
  // Sum of finished Evaporated water streams across P3.2 (null when P3.2 has no
  // finished streams or any Evaporated water stream is unfinished).
  evapWaterTotal: number | null
  hasUnfinishedEvap: boolean
  leastEvaporationHeat: number | null
  heatLossFactor: number | undefined
}

const columnSum = (
  units: readonly UnitEnergy[],
  pick: (unit: UnitEnergy) => number | null
): number | null => {
  if (units.length === 0) {
    return null
  }

  const values: number[] = []

  for (const unit of units) {
    const value = pick(unit)

    if (value === null) {
      return null
    }

    values.push(value)
  }

  return sum(values)
}

export function energyBalanceOf(
  p33Payload: Payload,
  p31Payload: Payload,
  p32Payload: Payload,
  closureLimit: number,
  precomputedStreams?: readonly CheckedStream[]
): EnergyBalanceSummary {
  const p31Units = tableOf(p31Payload, unitOperationsTable.key)
  const savedRows = new Map<string, JsonObject>()

  for (const row of tableOf(p33Payload, energyBalancesTable.key)) {
    const id = text.parse(row.id).trim()

    if (id !== "" && !savedRows.has(id)) {
      savedRows.set(id, row)
    }
  }

  const streams = precomputedStreams ?? streamsOf(p32Payload, p31Payload)
  const finished = streams.filter((stream) => stream.isFinished)

  const allEvapStreams = streams.filter(
    (stream) => stream.role === EVAPORATED_WATER
  )

  const hasUnfinishedEvap = allEvapStreams.some((stream) => !stream.isFinished)

  const evapStreams = finished.filter(
    (stream) => stream.role === EVAPORATED_WATER
  )

  const evapStreamsOf = Map.groupBy(evapStreams, ({ fromUnit }) => fromUnit)

  const units: UnitEnergy[] = p31Units.flatMap((unit): UnitEnergy[] => {
    const unitId = text.parse(unit.id).trim()

    if (unitId === "") {
      return []
    }

    const unitOperation = text.parse(unit.name).trim() || "-"
    const row = savedRows.get(unitId)

    const electricalIn = nonNegative(row?.electricalIn)
    const thermalIn = nonNegative(row?.thermalIn)
    const usefulDuty = nonNegative(row?.usefulDuty)
    const loss = nonNegative(row?.loss)

    const evapWater = sum(
      (evapStreamsOf.get(unitId) ?? []).map((stream) => stream.water)
    )

    const minEvapHeat = evapWater > 0 ? evaporationHeat(evapWater) : 0

    const isComplete =
      electricalIn !== null &&
      thermalIn !== null &&
      usefulDuty !== null &&
      loss !== null

    if (!isComplete) {
      return [
        {
          unitId,
          unitOperation,
          electricalIn,
          thermalIn,
          totalIn: null,
          usefulDuty,
          loss,
          closureError: null,
          isComplete: false,
          isClosed: false,
          gate: null,
          evapWater,
          minEvapHeat,
        },
      ]
    }

    const closure = energyClosure(
      electricalIn,
      thermalIn,
      usefulDuty,
      loss,
      closureLimit
    )

    return [
      {
        unitId,
        unitOperation,
        electricalIn,
        thermalIn,
        totalIn: closure.totalIn,
        usefulDuty,
        loss,
        closureError: closure.error,
        isComplete: true,
        isClosed: closure.isClosed,
        gate: closure.isClosed ? CLOSED : UNBALANCED,
        evapWater,
        minEvapHeat,
      },
    ]
  })

  const closedUnits = units.filter((unit) => unit.isClosed).length
  const electricalIn = columnSum(units, (unit) => unit.electricalIn)
  const thermalIn = columnSum(units, (unit) => unit.thermalIn)
  const usefulDuty = columnSum(units, (unit) => unit.usefulDuty)
  const loss = columnSum(units, (unit) => unit.loss)

  const totalIn =
    electricalIn !== null && thermalIn !== null
      ? cleanZero(electricalIn + thermalIn)
      : null

  const hasAllSums =
    electricalIn !== null &&
    thermalIn !== null &&
    usefulDuty !== null &&
    loss !== null

  const plantClosure = hasAllSums
    ? energyClosure(electricalIn, thermalIn, usefulDuty, loss, closureLimit)
    : undefined

  const plant: PlantEnergy = {
    hasComplete: hasAllSums,
    electricalIn,
    thermalIn,
    totalIn,
    usefulDuty,
    loss,
    error: plantClosure ? plantClosure.error : null,
    isClosed: plantClosure?.isClosed ?? false,
    closedUnits,
    totalUnits: units.length,
  }

  const evapWaterTotal =
    finished.length === 0 || hasUnfinishedEvap
      ? null
      : sum(evapStreams.map((stream) => stream.water))

  const leastEvaporationHeat =
    evapWaterTotal === null ? null : evaporationHeat(evapWaterTotal)

  return {
    units,
    plant,
    evapWaterTotal,
    hasUnfinishedEvap,
    leastEvaporationHeat,
    heatLossFactor: basisValue(p31Payload, "PDB-06"),
  }
}

export type SeasonalFactors = {
  feedMoisture: number | null
  evapFactor: number | null
  thermalFactor: number | null
  electricalFactor: number | null
  productFactor: number | null
}

export type SeasonalCase = {
  caseId: "SEN-01" | "SEN-02" | "SEN-03"
  scenario: string
  rawFeed: number | null
  feedMoisture: number | null
  evapLoad: number | null
  thermalDuty: number | null
  elecLoad: number | null
  productOut: number | null
  sizingBasis: string
}

export type SeasonalSummary = {
  marginPercent: number
  peakFeedFactor: number
  turndownLoad: number | null
  factors: {
    peak: SeasonalFactors
    turndown: SeasonalFactors
  }
  isComplete: boolean
  // Whether a stream with the role Raw material misses a cell, so there is no feed yet.
  hasUnfinishedRaw: boolean
  nominal: SeasonalCase
  peak: SeasonalCase
  turndown: SeasonalCase
  cases: [SeasonalCase, SeasonalCase, SeasonalCase]
}

const validMoisture = (value: JsonValue | undefined): number | null => {
  const parsed = number.safeParse(value)

  return parsed.success && parsed.data >= 0 && parsed.data < 100
    ? parsed.data
    : null
}

const validPeakFactor = (value: JsonValue | undefined): number | null => {
  const parsed = number.safeParse(value)

  return parsed.success && parsed.data > 0 ? parsed.data : null
}

const validTurndownFactor = (value: JsonValue | undefined): number | null => {
  const parsed = number.safeParse(value)

  return parsed.success && parsed.data > 0 && parsed.data <= 1
    ? parsed.data
    : null
}

const scaled = (base: number | null, factor: number | null): number | null =>
  base === null || factor === null ? null : cleanZero(base * factor)

const allPresent = (factors: SeasonalFactors) =>
  factors.feedMoisture !== null &&
  factors.evapFactor !== null &&
  factors.thermalFactor !== null &&
  factors.electricalFactor !== null &&
  factors.productFactor !== null

export function seasonalCasesOf(
  p33Payload: Payload,
  p31Payload: Payload,
  p32Payload: Payload,
  limits: LimitsNow,
  precomputed?: {
    streams?: readonly CheckedStream[]
    energy?: EnergyBalanceSummary
  }
): SeasonalSummary {
  const streams = precomputed?.streams ?? streamsOf(p32Payload, p31Payload)

  const energy =
    precomputed?.energy ??
    energyBalanceOf(
      p33Payload,
      p31Payload,
      p32Payload,
      closureLimitOf(limits),
      streams
    )

  const finished = streams.filter((stream) => stream.isFinished)

  const allRaw = streams.filter((stream) => stream.role === RAW_MATERIAL)
  const rawStreams = finished.filter((stream) => stream.role === RAW_MATERIAL)
  const hasUnfinishedRaw = allRaw.some((stream) => !stream.isFinished)

  const allProduct = streams.filter((stream) => stream.role === PRODUCT)
  const productStreams = finished.filter((stream) => stream.role === PRODUCT)
  const hasUnfinishedProduct = allProduct.some((stream) => !stream.isFinished)

  const nominalFeed =
    rawStreams.length > 0 && !hasUnfinishedRaw
      ? sum(rawStreams.map((s) => s.total))
      : null

  const rawWater =
    rawStreams.length > 0 && !hasUnfinishedRaw
      ? sum(rawStreams.map((s) => s.water))
      : null

  const nominalMoisture =
    nominalFeed !== null && nominalFeed > 0 && rawWater !== null
      ? cleanZero((rawWater / nominalFeed) * 100)
      : null

  const nominalProduct =
    productStreams.length > 0 && !hasUnfinishedProduct
      ? sum(productStreams.map((s) => s.total))
      : null

  const nominalEvap = energy.evapWaterTotal
  const nominalThermal = energy.plant.thermalIn
  const nominalElec = energy.plant.electricalIn

  const marginPercent = seasonalMarginOf(limits)
  const peakFeedFactor = cleanZero(1 + marginPercent / 100)

  const parsedTurndown = number.safeParse(p33Payload?.turndownLoad)

  const turndownLoad =
    parsedTurndown.success &&
    parsedTurndown.data > 0 &&
    parsedTurndown.data <= 100
      ? parsedTurndown.data
      : null

  const rows = factorRowsOf(p33Payload)
  const peakRow = rows.find((row) => row.id === PEAK_CASE_ID)
  const turndownRow = rows.find((row) => row.id === TURNDOWN_CASE_ID)

  const peakFactors: SeasonalFactors = {
    feedMoisture: validMoisture(peakRow?.feedMoisture),
    evapFactor: validPeakFactor(peakRow?.evapFactor),
    thermalFactor: validPeakFactor(peakRow?.thermalFactor),
    electricalFactor: validPeakFactor(peakRow?.electricalFactor),
    productFactor: validPeakFactor(peakRow?.productFactor),
  }

  const turndownFactors: SeasonalFactors = {
    feedMoisture: validMoisture(turndownRow?.feedMoisture),
    evapFactor: validTurndownFactor(turndownRow?.evapFactor),
    thermalFactor: validTurndownFactor(turndownRow?.thermalFactor),
    electricalFactor: validTurndownFactor(turndownRow?.electricalFactor),
    productFactor: validTurndownFactor(turndownRow?.productFactor),
  }

  const nominal: SeasonalCase = {
    caseId: "SEN-01",
    scenario: "Nominal Dry-Season Baseline",
    rawFeed: nominalFeed,
    feedMoisture: nominalMoisture,
    evapLoad: nominalEvap,
    thermalDuty: nominalThermal,
    elecLoad: nominalElec,
    productOut: nominalProduct,
    sizingBasis: "Baseline",
  }

  const peak: SeasonalCase = {
    caseId: PEAK_CASE_ID,
    scenario: "Peak Wet-Season",
    rawFeed: scaled(nominalFeed, peakFeedFactor),
    feedMoisture: peakFactors.feedMoisture,
    evapLoad: scaled(nominalEvap, peakFactors.evapFactor),
    thermalDuty: scaled(nominalThermal, peakFactors.thermalFactor),
    elecLoad: scaled(nominalElec, peakFactors.electricalFactor),
    productOut: scaled(nominalProduct, peakFactors.productFactor),
    sizingBasis: "Design Basis (P4)",
  }

  const turndownFeedFactor =
    turndownLoad === null ? null : cleanZero(turndownLoad / 100)

  const turndown: SeasonalCase = {
    caseId: TURNDOWN_CASE_ID,
    scenario: "Turn-Down Minimum",
    rawFeed: scaled(nominalFeed, turndownFeedFactor),
    feedMoisture: turndownFactors.feedMoisture,
    evapLoad: scaled(nominalEvap, turndownFactors.evapFactor),
    thermalDuty: scaled(nominalThermal, turndownFactors.thermalFactor),
    elecLoad: scaled(nominalElec, turndownFactors.electricalFactor),
    productOut: scaled(nominalProduct, turndownFactors.productFactor),
    sizingBasis: "Turn-Down Check",
  }

  const isComplete =
    turndownLoad !== null &&
    allPresent(peakFactors) &&
    allPresent(turndownFactors)

  return {
    marginPercent,
    peakFeedFactor,
    turndownLoad,
    factors: { peak: peakFactors, turndown: turndownFactors },
    isComplete,
    hasUnfinishedRaw,
    nominal,
    peak,
    turndown,
    cases: [nominal, peak, turndown],
  }
}

const flowOrDash = (value: number | null) =>
  value === null ? "-" : flowText(value)

// Worked-out cells, totals and seasonal sensitivity table for P3.3 as it is typed.
export function energyBalanceValues(
  payload: JsonObject,
  around: Around
): JsonObject {
  const p31 = around.records[DESIGN_BASIS]
  const p32 = around.records[MASS_BALANCE]
  const limit = closureLimitOf(around.limits)
  const streams = streamsOf(p32, p31)
  const energy = energyBalanceOf(payload, p31, p32, limit, streams)

  const seasonal = seasonalCasesOf(payload, p31, p32, around.limits, {
    streams,
    energy,
  })

  const byId = new Map(energy.units.map((unit) => [unit.unitId, unit]))

  const energyRows = tableOf(payload, energyBalancesTable.key).map((row) => {
    const unit = byId.get(text.parse(row.id).trim())

    if (!unit) {
      return {
        unitOperation: "-",
        totalIn: "-",
        closureError: "-",
        energyGate: "-",
      }
    }

    return {
      unitOperation: unit.unitOperation,
      totalIn: flowOrDash(unit.totalIn),
      closureError: errorText(unit.closureError),
      energyGate: unit.gate ?? "-",
    }
  })

  const seasonalRows = seasonal.cases.map((each) => ({
    caseId: each.caseId,
    scenario: each.scenario,
    rawFeed: flowOrDash(each.rawFeed),
    feedMoisture: moistureText(each.feedMoisture),
    evapLoad: flowOrDash(each.evapLoad),
    thermalDuty: flowOrDash(each.thermalDuty),
    elecLoad: flowOrDash(each.elecLoad),
    productOut: flowOrDash(each.productOut),
    sizingBasis: each.sizingBasis,
  }))

  return {
    energyBalances: energyRows,
    electricityIn: kwText(energy.plant.electricalIn),
    heatIn: kwText(energy.plant.thermalIn),
    totalEnergyIn: kwText(energy.plant.totalIn),
    usefulDutyTotal: kwText(energy.plant.usefulDuty),
    lossesTotal: kwText(energy.plant.loss),
    plantEnergyError: errorText(energy.plant.error),
    unitsClosed: `${energy.plant.closedUnits} of ${energy.plant.totalUnits}`,
    leastEvapHeat: leastHeatText(energy.leastEvaporationHeat),
    seasonalCases: seasonalRows,
  }
}
