import type { JsonObject } from "@imhogen/engine/db/schema"
import { isUsed } from "@imhogen/engine/fields/used-cells"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import { machinesOf } from "@/lib/equipment"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import { flowText, moistureText } from "@/lib/mass-balance"
import {
  limitOf,
  NOT_SET,
  numberText,
  rounded,
  type LimitsNow,
} from "@/lib/project-limits"
import {
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import { EQUIPMENT, numberOf, textOf } from "@/workbooks/03D/equipment"
import {
  CIVIL_TIES,
  civilTiesTable,
  COMPRESSOR,
  CONFIRMED,
  DEFAULT_POWER_FACTOR,
  DEFICIT,
  EQUIPMENT_DEMAND,
  GENERATOR,
  INFRASTRUCTURE,
  infrastructureTable,
  kindUnits,
  LOCKED,
  OTHER_CONSUMERS,
  OTHER_KIND,
  SITE_ADEQUACY,
  TOTAL_DEMAND,
  WATER_FILTER,
  WATER_TANK,
  WITHIN_SUPPLY,
  type InfraKind,
} from "@/workbooks/03D/utilities"

export {
  DEFAULT_POWER_FACTOR,
  DEFICIT,
  EQUIPMENT_DEMAND,
  INFRASTRUCTURE,
  SITE_ADEQUACY,
  TOTAL_DEMAND,
  WITHIN_SUPPLY,
}

type Payload = JsonObject | undefined

const NOTHING = "-"

export const POWER_FACTOR_RANGE = "Enter a number from 0.5 to 1."

export const LOAD_FACTOR_RANGE = "Enter a number from 0 to 1."

export const ZERO_OR_MORE = "Enter 0 or more."

export const ABOVE_ZERO = "Enter a number above 0."

export const POWER_SUPPLY_NOT_SET =
  "The site power supply is not set. Ask your supervisor to set it."

export const WATER_SUPPLY_NOT_SET =
  "The site water supply is not set. Ask your supervisor to set it."

const isValidPowerFactor = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value >= 0.5 && value <= 1

const isValidLoadFactor = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value >= 0 && value <= 1

const isNonNegative = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value >= 0

const isPositive = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value > 0

const isInfraKind = (value: string | undefined): value is InfraKind =>
  value !== undefined && Object.hasOwn(kindUnits, value)

const inTable =
  (field: string, row: number) =>
  ({ column, message }: { column: string; message: string }): FieldError => ({
    field,
    row,
    column,
    message,
  })

const demandRowProblems = (
  row: JsonObject,
  includeInstalled: boolean
): { column: string; message: string }[] => {
  const loadFactor = numberOf(row.loadFactor)
  const installed = numberOf(row.installedKw)
  const water = numberOf(row.water)
  const air = numberOf(row.air)
  const thermal = numberOf(row.thermal)

  return [
    ...(includeInstalled && installed !== undefined && installed < 0
      ? [{ column: "installedKw", message: ZERO_OR_MORE }]
      : []),
    ...(loadFactor !== undefined && !isValidLoadFactor(loadFactor)
      ? [{ column: "loadFactor", message: LOAD_FACTOR_RANGE }]
      : []),
    ...(water !== undefined && water < 0
      ? [{ column: "water", message: ZERO_OR_MORE }]
      : []),
    ...(air !== undefined && air < 0
      ? [{ column: "air", message: ZERO_OR_MORE }]
      : []),
    ...(thermal !== undefined && thermal < 0
      ? [{ column: "thermal", message: ZERO_OR_MORE }]
      : []),
  ]
}

export function utilityBalanceProblems(payload: JsonObject): FieldError[] {
  const pf = numberOf(payload.powerFactor)

  return [
    ...(pf !== undefined && !isValidPowerFactor(pf)
      ? [{ field: "powerFactor", message: POWER_FACTOR_RANGE }]
      : []),
    ...tableOf(payload, EQUIPMENT_DEMAND).flatMap((row, index) =>
      demandRowProblems(row, false).map(inTable(EQUIPMENT_DEMAND, index))
    ),
    ...tableOf(payload, OTHER_CONSUMERS).flatMap((row, index) =>
      demandRowProblems(row, true).map(inTable(OTHER_CONSUMERS, index))
    ),
  ]
}

export type UtilityConsumer = {
  id: string
  name: string
  installedKw: number | undefined
  loadFactor: number | undefined
  runningKw: number | undefined
  apparentKva: number | undefined
  water: number | undefined
  air: number | undefined
  thermal: number | undefined
  isComplete: boolean
  row: JsonObject
  // Full-precision values used for summing before rounding.
  rawRunningKw: number
  rawApparentKva: number
}

export type DemandTotals = {
  installedKw: number
  runningKw: number
  // Unknown while the power factor is missing or out of range.
  apparentKva: number | undefined
  water: number
  air: number
  thermal: number
}

export type AdequacyRow = {
  peak: number | undefined
  supply: number | null
  spare: number | undefined
  utilization: number | undefined
  result: typeof WITHIN_SUPPLY | typeof DEFICIT | typeof NOTHING
}

export type UtilityBalance = {
  powerFactor: number | undefined
  rawPowerFactor: number | undefined
  peakStartupFactor: number
  equipment: UtilityConsumer[]
  other: UtilityConsumer[]
  running: DemandTotals
  peak: DemandTotals
  power: AdequacyRow
  water: AdequacyRow
}

function consumerFrom(
  row: JsonObject,
  {
    id,
    name,
    installedKw,
    needsName,
  }: {
    id: string
    name: string
    installedKw: number | undefined
    needsName: boolean
  },
  powerFactor: number | undefined
): UtilityConsumer {
  const validInstalled = isNonNegative(installedKw) ? installedKw : undefined
  const rawLoad = numberOf(row.loadFactor)
  const loadFactor = isValidLoadFactor(rawLoad) ? rawLoad : undefined
  const rawWater = numberOf(row.water)
  const water = isNonNegative(rawWater) ? rawWater : undefined
  const rawAir = numberOf(row.air)
  const air = isNonNegative(rawAir) ? rawAir : undefined
  const rawThermal = numberOf(row.thermal)
  const thermal = isNonNegative(rawThermal) ? rawThermal : undefined

  const rawRunning =
    validInstalled !== undefined && loadFactor !== undefined
      ? validInstalled * loadFactor
      : undefined

  const rawApparent =
    rawRunning !== undefined && powerFactor !== undefined
      ? rawRunning / powerFactor
      : undefined

  const isComplete =
    (!needsName || name !== "") &&
    validInstalled !== undefined &&
    loadFactor !== undefined &&
    water !== undefined &&
    air !== undefined &&
    thermal !== undefined

  return {
    id,
    name,
    installedKw: validInstalled,
    loadFactor,
    runningKw: rawRunning === undefined ? undefined : rounded(rawRunning),
    apparentKva: rawApparent === undefined ? undefined : rounded(rawApparent),
    water,
    air,
    thermal,
    isComplete,
    row,
    rawRunningKw: rawRunning ?? 0,
    rawApparentKva: rawApparent ?? 0,
  }
}

function adequacyOf(
  peak: number | undefined,
  supply: number | null
): AdequacyRow {
  if (supply === null || peak === undefined) {
    return {
      peak,
      supply,
      spare: undefined,
      utilization: undefined,
      result: NOTHING,
    }
  }

  const spare = rounded(supply - peak)
  const utilization = peak / supply

  return {
    peak,
    supply,
    spare,
    utilization,
    result: rounded(peak) <= rounded(supply) ? WITHIN_SUPPLY : DEFICIT,
  }
}

// Pure calculation of the site utility balance and peak demand from saved answers and
// project limits. Used by P4.3, P4.4, gate PG-4 checks, and later phases (safety study
// and plant layout).
export function utilityBalanceOf(
  records: GateWork["records"],
  limits: LimitsNow
): UtilityBalance {
  const balance = records[SITE_UTILITY_BALANCE]
  const machines = machinesOf(records[EQUIPMENT_SCHEDULE])
  const rawPowerFactor = numberOf(balance?.powerFactor)

  const powerFactor = isValidPowerFactor(rawPowerFactor)
    ? rawPowerFactor
    : undefined

  const peakStartupFactor =
    limits.peak_startup_factor ?? limitOf("peak_startup_factor").startsOn!

  const savedByMachine = new Map(
    tableOf(balance, EQUIPMENT_DEMAND).flatMap((row) => {
      const id = textOf(row.id)

      return id ? [[id, row] as const] : []
    })
  )

  const equipment = machines.map((machine) => {
    const row = savedByMachine.get(machine.id) ?? { id: machine.id }

    return consumerFrom(
      row,
      {
        id: machine.id,
        name: machine.name,
        installedKw: machine.totalPower,
        needsName: false,
      },
      powerFactor
    )
  })

  const other = tableOf(balance, OTHER_CONSUMERS).map((row) =>
    consumerFrom(
      row,
      {
        id: textOf(row.id) ?? "",
        name: textOf(row.name) ?? "",
        installedKw: numberOf(row.installedKw),
        needsName: true,
      },
      powerFactor
    )
  )

  const all = [...equipment, ...other]

  const rawInstalled = all.reduce((sum, each) => sum + (each.installedKw ?? 0), 0)
  const rawRunning = all.reduce((sum, each) => sum + each.rawRunningKw, 0)
  const rawApparent = all.reduce((sum, each) => sum + each.rawApparentKva, 0)
  const rawWater = all.reduce((sum, each) => sum + (each.water ?? 0), 0)
  const rawAir = all.reduce((sum, each) => sum + (each.air ?? 0), 0)
  const rawThermal = all.reduce((sum, each) => sum + (each.thermal ?? 0), 0)

  const running: DemandTotals = {
    installedKw: rounded(rawInstalled),
    runningKw: rounded(rawRunning),
    apparentKva: powerFactor === undefined ? undefined : rounded(rawApparent),
    water: rounded(rawWater),
    air: rounded(rawAir),
    thermal: rounded(rawThermal),
  }

  const peak: DemandTotals = {
    installedKw: running.installedKw,
    runningKw: rounded(rawRunning * peakStartupFactor),
    apparentKva:
      powerFactor === undefined
        ? undefined
        : rounded(rawApparent * peakStartupFactor),
    water: rounded(rawWater * peakStartupFactor),
    air: rounded(rawAir * peakStartupFactor),
    thermal: rounded(rawThermal * peakStartupFactor),
  }

  return {
    powerFactor,
    rawPowerFactor,
    peakStartupFactor,
    equipment,
    other,
    running,
    peak,
    power: adequacyOf(peak.apparentKva, limits.site_power_supply),
    water: adequacyOf(peak.water, limits.site_water_supply),
  }
}

export type FactorProblem = { problem?: string }

// Why the apparent power is unknown, for the checks that need it.
export function powerFactorProblem({
  rawPowerFactor,
  powerFactor,
}: Pick<UtilityBalance, "rawPowerFactor" | "powerFactor">): FactorProblem {
  if (rawPowerFactor === undefined) {
    return { problem: "The plant power factor is not filled in." }
  }

  return powerFactor === undefined
    ? { problem: "The plant power factor must be from 0.5 to 1." }
    : {}
}

const shownAmount = (value: number | undefined) =>
  value === undefined ? NOTHING : flowText(value)

// For check messages: up to 3 decimals, falling back to full precision when a tiny
// non-zero margin or excess would otherwise round to "0".
export function checkAmount(value: number): string {
  const short = flowText(value)

  return value !== 0 && short === "0" ? numberText(value) : short
}

export function utilityBalanceValues(
  payload: JsonObject,
  { records, limits }: GateWork
): JsonObject {
  const balance = utilityBalanceOf(
    { ...records, [SITE_UTILITY_BALANCE]: payload },
    limits
  )

  const byId = new Map(balance.equipment.map((each) => [each.id, each]))

  const equipmentRows = tableOf(payload, EQUIPMENT_DEMAND).map((row) => {
    const consumer = byId.get(textOf(row.id) ?? "")

    return consumer
      ? {
          name: consumer.name || NOTHING,
          installedKw: shownAmount(consumer.installedKw),
          runningKw: shownAmount(consumer.runningKw),
          apparentKva: shownAmount(consumer.apparentKva),
        }
      : {
          name: NOTHING,
          installedKw: NOTHING,
          runningKw: NOTHING,
          apparentKva: NOTHING,
        }
  })

  const otherRows = balance.other.map((consumer) => ({
    runningKw: shownAmount(consumer.runningKw),
    apparentKva: shownAmount(consumer.apparentKva),
  }))

  const demandRow = (label: string, totals: DemandTotals): JsonObject => ({
    demand: label,
    installedKw: flowText(totals.installedKw),
    runningKw: flowText(totals.runningKw),
    apparentKva: shownAmount(totals.apparentKva),
    water: flowText(totals.water),
    air: flowText(totals.air),
    thermal: flowText(totals.thermal),
  })

  const adequacyRow = (
    utility: string,
    unit: string,
    check: AdequacyRow
  ): JsonObject => ({
    utility,
    peakDemand: shownAmount(check.peak),
    unit,
    siteSupply: check.supply === null ? NOT_SET : flowText(check.supply),
    spareMargin: shownAmount(check.spare),
    utilization:
      check.utilization === undefined
        ? NOTHING
        : moistureText(check.utilization * 100),
    result: check.result,
  })

  return {
    [EQUIPMENT_DEMAND]: equipmentRows,
    [OTHER_CONSUMERS]: otherRows,
    [TOTAL_DEMAND]: [
      demandRow("Running", balance.running),
      demandRow("Peak", balance.peak),
    ],
    [SITE_ADEQUACY]: [
      adequacyRow("Electrical Power", "kVA", balance.power),
      adequacyRow("Process & CIP Water", "m³/hr", balance.water),
    ],
  }
}

export function utilityInfraProblems(payload: JsonObject): FieldError[] {
  const capacityColumn = infrastructureTable.columns.find(
    ({ key }) => key === "sizedCapacity"
  )

  return tableOf(payload, INFRASTRUCTURE).flatMap((row, index) => {
    if (!isUsed(capacityColumn, row)) {
      return []
    }

    const capacity = numberOf(row.sizedCapacity)

    return capacity !== undefined && !isPositive(capacity)
      ? [
          inTable(INFRASTRUCTURE, index)({
            column: "sizedCapacity",
            message: ABOVE_ZERO,
          }),
        ]
      : []
  })
}

export type InfraRow = {
  id: string
  kind: InfraKind | undefined
  unit: string
  needed: number | undefined
  sizedCapacity: number | undefined
  bigEnough: "Yes" | "No" | typeof NOTHING
  isComplete: boolean
  isLocked: boolean
  row: JsonObject
}

export type CivilRow = {
  id: string
  isComplete: boolean
  isConfirmed: boolean
  row: JsonObject
}

const machineOptionsIn = (schedule: Payload): string[] =>
  tableOf(schedule, EQUIPMENT).flatMap((row) => {
    const id = textOf(row.id)
    const name = textOf(row.name)

    return id && name ? [`${id}: ${name}`] : []
  })

const withMachineOptions = (table: TableField, schedule: Payload): TableField => ({
  ...table,
  columns: table.columns.map((column) =>
    column.key === "equipment" && column.type === "select"
      ? { ...column, options: machineOptionsIn(schedule) }
      : column
  ),
})

export function infraRowsOf(
  records: GateWork["records"],
  limits: LimitsNow
): InfraRow[] {
  const payload = records[UTILITY_INFRA_CIVIL]
  const balance = utilityBalanceOf(records, limits)

  const waterStorageTime =
    limits.water_storage_time ?? limitOf("water_storage_time").startsOn!

  const generatorSizeFactor =
    limits.generator_size_factor ?? limitOf("generator_size_factor").startsOn!

  const { apparentKva } = balance.peak

  const neededByKind: Record<
    Exclude<InfraKind, typeof OTHER_KIND>,
    number | undefined
  > = {
    [WATER_TANK]: rounded(balance.peak.water * waterStorageTime),
    [GENERATOR]:
      apparentKva === undefined
        ? undefined
        : rounded(apparentKva * generatorSizeFactor),
    [COMPRESSOR]: rounded(balance.peak.air),
    [WATER_FILTER]: rounded(balance.peak.water),
  }

  const rows = tableOf(payload, INFRASTRUCTURE)
  const finished = finishedRows(infrastructureTable, payload)

  const badRows = new Set(
    utilityInfraProblems(payload ?? {}).flatMap(({ row }) =>
      row === undefined ? [] : [row]
    )
  )

  const combinedTotals = new Map<InfraKind, number>()

  for (const row of rows) {
    const rawKind = textOf(row.kind)
    const capacity = numberOf(row.sizedCapacity)

    if (
      isInfraKind(rawKind) &&
      rawKind !== OTHER_KIND &&
      rawKind !== WATER_FILTER &&
      isPositive(capacity)
    ) {
      combinedTotals.set(
        rawKind,
        (combinedTotals.get(rawKind) ?? 0) + capacity
      )
    }
  }

  return rows.map((row, index) => {
    const rawKind = textOf(row.kind)
    const kind = isInfraKind(rawKind) ? rawKind : undefined
    const rawCap = numberOf(row.sizedCapacity)

    const sizedCapacity =
      kind && kind !== OTHER_KIND && isPositive(rawCap) ? rawCap : undefined

    const unit = kind ? kindUnits[kind] : NOTHING

    const needed =
      kind && kind !== OTHER_KIND ? neededByKind[kind] : undefined

    let bigEnough: "Yes" | "No" | typeof NOTHING = NOTHING

    if (kind && kind !== OTHER_KIND && sizedCapacity !== undefined && needed !== undefined) {
      const provided =
        kind === WATER_FILTER
          ? sizedCapacity
          : (combinedTotals.get(kind) ?? 0)

      bigEnough = rounded(provided) >= rounded(needed) ? "Yes" : "No"
    }

    const isComplete = finished[index] === true && !badRows.has(index)

    return {
      id: textOf(row.id) ?? "",
      kind,
      unit,
      needed,
      sizedCapacity,
      bigEnough,
      isComplete,
      isLocked: row.status === LOCKED,
      row,
    }
  })
}

export function civilRowsOf(records: GateWork["records"]): CivilRow[] {
  const payload = records[UTILITY_INFRA_CIVIL]
  const table = withMachineOptions(civilTiesTable, records[EQUIPMENT_SCHEDULE])
  const finished = finishedRows(table, payload)

  return tableOf(payload, CIVIL_TIES).map((row, index) => ({
    id: textOf(row.id) ?? "",
    isComplete: finished[index] === true,
    isConfirmed: row.status === CONFIRMED,
    row,
  }))
}

export function utilityInfraValues(
  payload: JsonObject,
  { records, limits }: GateWork
): JsonObject {
  const merged = { ...records, [UTILITY_INFRA_CIVIL]: payload }
  const infra = infraRowsOf(merged, limits)
  const civil = civilRowsOf(merged)
  const locked = infra.filter(({ isComplete, isLocked }) => isComplete && isLocked).length

  const confirmed = civil.filter(
    ({ isComplete, isConfirmed }) => isComplete && isConfirmed
  ).length

  return {
    [INFRASTRUCTURE]: infra.map(({ unit, needed, bigEnough }) => ({
      unit,
      needed: shownAmount(needed),
      bigEnough,
    })),
    infraLocked: `${locked} of ${infra.length}`,
    civilConfirmed: `${confirmed} of ${civil.length}`,
  }
}
