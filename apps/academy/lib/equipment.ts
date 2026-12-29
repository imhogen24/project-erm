import type { JsonObject } from "@imhogen/engine/db/schema"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions, repeatedRows } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import { numberOf, textOf } from "@/lib/cell-values"
import type { SeasonalCase } from "@/lib/energy-balance"
import { finishedRows } from "@/lib/finished-rows"
import { firstById } from "@/lib/first-by-id"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { flowText, isOffered } from "@/lib/mass-balance"
import { rounded } from "@/lib/project-limits"
import { EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import {
  BUY,
  CUSTOM,
  DATASHEETS,
  EQUIPMENT,
  isNotApplicable,
  MACHINE,
  NEEDS_ONE,
  UNITS,
} from "@/workbooks/03D/equipment"
import { datasheetsTable, scheduleTable } from "@/workbooks/03D/tables"

export { BUY, CUSTOM, DATASHEETS, EQUIPMENT, MACHINE }

// The machines of a new line and their datasheets: the sums and rules of P4.1 and P4.2
// as they are typed, of their checks, and for the later phases. Everything here reads
// saved answers only.

type Payload = JsonObject | undefined

export const ZERO_OR_MORE = "Enter 0 or more."

export const WHOLE_ABOVE_ZERO = "Enter a whole number above 0."

// The engine's own words for a number that must be positive. Its rule would refuse the
// draft too, so the screen asks for it here.
export const MORE_THAN_ZERO = "Must be more than 0"

export const LESS_THAN_DRY =
  "The operating mass includes the machine. Enter at least the dry mass."

export const NO_SUPPLY =
  "Write voltage, phases and frequency, such as 400V / 3-Ph / 50Hz, or N/A."

export const NEEDS_SUPPLY = "This machine uses power. Write its supply."

const NOTHING = "-"

// The rows a pick list offers, as "UOP-02: Peeling": those with an ID and a name.
const optionsIn = (payload: Payload, field: string) =>
  ownRowOptions(
    [{ field, column: "id", describedBy: "name" }],
    payload ?? {}
  ).filter(isOffered)

const idOf = (row: JsonObject) => textOf(row.id) ?? ""

// The table with what its one list from another screen offers, so that a pick of a row
// that is gone is no answer.
const withOptions = (
  table: TableField,
  key: string,
  options: string[]
): TableField => ({
  ...table,
  columns: table.columns.map((column) =>
    column.type === "select" && column.key === key
      ? { ...column, options }
      : column
  ),
})

// The rows that are complete: every cell answered, and none of them wrong.
function completeRows(
  table: TableField,
  payload: Payload,
  problems: readonly FieldError[],
  repeated: ReadonlySet<number> = new Set()
): boolean[] {
  const wrong = new Set([...problems.map(({ row }) => row), ...repeated])

  return finishedRows(table, payload).map(
    (isFinished, index) => isFinished && !wrong.has(index)
  )
}

const inTable =
  (field: string, row: number) =>
  (problem: { column: string; message: string }): FieldError => ({
    field,
    row,
    ...problem,
  })

// What is wrong with the machines beyond the cells' own rules. An empty cell is for the
// rule that it must be filled in.
export const scheduleProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, EQUIPMENT).flatMap((row, index) => {
    const power = numberOf(row.unitPower)
    const quantity = numberOf(row.quantity)

    return [
      ...(power !== undefined && power < 0
        ? [{ column: "unitPower", message: ZERO_OR_MORE }]
        : []),
      ...(quantity !== undefined && !isCount(quantity)
        ? [{ column: "quantity", message: WHOLE_ABOVE_ZERO }]
        : []),
    ].map(inTable(EQUIPMENT, index))
  })

const isCount = (value: number) => Number.isInteger(value) && value > 0

// Unit power times quantity. Nothing while one of them is missing or cannot be right.
export function totalPowerOf(row: JsonObject): number | undefined {
  const power = numberOf(row.unitPower)
  const quantity = numberOf(row.quantity)

  return power === undefined ||
    power < 0 ||
    quantity === undefined ||
    !isCount(quantity)
    ? undefined
    : rounded(power * quantity)
}

export type Machine = {
  id: string
  name: string
  // The unit operations it serves, by their IDs.
  units: string[]
  unitPower: number | undefined
  totalPower: number | undefined
  isBought: boolean
  isCustom: boolean
  isComplete: boolean
  row: JsonObject
}

// Every row of P4.1, in its order, also one nobody has written in.
export function machinesOf(
  payload: Payload,
  units: Payload = payload
): Machine[] {
  const table = withOptions(
    scheduleTable,
    "unitOperations",
    optionsIn(units, UNITS)
  )

  const complete = completeRows(table, payload, scheduleProblems(payload ?? {}))

  return tableOf(payload, EQUIPMENT).map((row, index) => ({
    id: idOf(row),
    name: textOf(row.name) ?? "",
    units: picksOf(textOf(row.unitOperations) ?? ""),
    unitPower: numberOf(row.unitPower),
    totalPower: totalPowerOf(row),
    isBought: row.route === BUY,
    isCustom: row.route === CUSTOM,
    isComplete: complete[index] === true,
    row,
  }))
}

// The sum of the total powers, in kW.
export const installedPowerOf = (machines: readonly Machine[]) =>
  rounded(machines.reduce((sum, { totalPower = 0 }) => sum + totalPower, 0))

const named = (machines: readonly Machine[]) =>
  machines.filter(({ name }) => name !== "")

export const customMachinesOf = (machines: readonly Machine[]) =>
  named(machines).filter(({ isCustom }) => isCustom)

// How many machines have a name, and how many of those are bought and designed.
export const machineCounts = (machines: readonly Machine[]) => ({
  machines: named(machines).length,
  bought: named(machines).filter(({ isBought }) => isBought).length,
  custom: customMachinesOf(machines).length,
})

// The unit operations P4.1 holds of the line, by their IDs.
export const unitIdsOf = (payload: Payload): string[] =>
  optionsIn(payload, UNITS).map(idOfOption)

export const uncoveredUnits = (
  units: readonly string[],
  machines: readonly Machine[]
) => {
  const covered = new Set(machines.flatMap((each) => each.units))

  return units.filter((unit) => !covered.has(unit))
}

export const powerText = (value: number) => `${flowText(value)} kW`

export const coveredText = (
  all: readonly string[],
  missing: readonly string[]
) => `${all.length - missing.length} of ${all.length}`

// "1,150 kg/hr raw feed, …": what every machine must be sized for. "-" while the line
// is not approved.
export function peakText(peak: SeasonalCase | undefined): string {
  if (!peak) {
    return NOTHING
  }

  const said = (value: number | null) =>
    value === null ? NOTHING : flowText(value)

  return [
    `${said(peak.rawFeed)} kg/hr raw feed`,
    `${said(peak.evapLoad)} kg/hr of water to evaporate`,
    `${said(peak.thermalDuty)} kW heat`,
    `${said(peak.elecLoad)} kW electricity`,
  ].join(", ")
}

// What P4.1 works out as it is typed. The page does not get the units with the answers,
// so they come with the saved screen.
export function scheduleValues(
  payload: JsonObject,
  { records, peak }: Pick<Around, "records" | "peak">
): JsonObject {
  const held = payload[UNITS] ? payload : records[EQUIPMENT_SCHEDULE]
  const machines = machinesOf(payload, held)
  const { machines: count, bought, custom } = machineCounts(machines)
  const units = unitIdsOf(held)

  return {
    // An earlier version has no such line (lib/live-values.ts).
    ...(peak !== undefined && { peakCase: peak }),
    [EQUIPMENT]: machines.map(({ row, totalPower, isCustom }) => ({
      ...row,
      totalPower: totalPower === undefined ? NOTHING : flowText(totalPower),
      productProject: isCustom ? NEEDS_ONE : NOTHING,
    })),
    machineCount: String(count),
    boughtCount: String(bought),
    customCount: String(custom),
    installedPower: powerText(installedPowerOf(machines)),
    unitsCovered: coveredText(units, uncoveredUnits(units, machines)),
  }
}

// The voltage, the phases and the frequency, whatever the capitals and spaces, and with
// anything after them, such as "(VFD)".
const supplyParts = [
  /\d\s*k?v(?:ac|dc)?(?![a-z])/i,
  /(?<![\d.,])[13][\s-]*ph/i,
  /\d\s*hz(?![a-z])/i,
]

export const isSupply = (text: string) =>
  supplyParts.every((part) => part.test(text))

function supplyProblem(row: JsonObject, machine: Machine | undefined) {
  const supply = textOf(row.supply)

  if (supply === undefined) {
    return undefined
  }

  if (isNotApplicable(supply)) {
    return (machine?.unitPower ?? 0) > 0 ? NEEDS_SUPPLY : undefined
  }

  return isSupply(supply) ? undefined : NO_SUPPLY
}

const sizes = ["length", "width", "height", "dryMass", "operatingMass"]

// Those with a name, by their IDs.
const machinesById = (machines: readonly Machine[]) =>
  firstById(named(machines))

const machineNamed = (
  row: JsonObject,
  machines: ReadonlyMap<string, Machine>
) => machines.get(textOf(row[MACHINE]) ?? "")

function sheetProblems(
  payload: JsonObject,
  machines: readonly Machine[]
): FieldError[] {
  const byId = machinesById(machines)

  return tableOf(payload, DATASHEETS).flatMap((row, index) => {
    const dry = numberOf(row.dryMass)
    const operating = numberOf(row.operatingMass)
    const supply = supplyProblem(row, machineNamed(row, byId))

    return [
      ...sizes.flatMap((column) => {
        const value = numberOf(row[column])

        return value !== undefined && value <= 0
          ? [{ column, message: MORE_THAN_ZERO }]
          : []
      }),
      ...(dry !== undefined &&
      operating !== undefined &&
      operating > 0 &&
      operating < dry
        ? [{ column: "operatingMass", message: LESS_THAN_DRY }]
        : []),
      ...(supply ? [{ column: "supply", message: supply }] : []),
    ].map(inTable(DATASHEETS, index))
  })
}

export type Datasheet = {
  id: string
  // The machine it names, if that machine is still there.
  machine: Machine | undefined
  isComplete: boolean
  row: JsonObject
}

// Every row of P4.2 with its machine of P4.1, in its order.
export function datasheetsOf(payload: Payload, schedule: Payload): Datasheet[] {
  const machines = machinesOf(schedule)

  const table = withOptions(
    datasheetsTable,
    MACHINE,
    optionsIn(schedule, EQUIPMENT)
  )

  const complete = completeRows(
    table,
    payload,
    sheetProblems(payload ?? {}, machines),
    repeatedRows(datasheetsTable, payload?.[DATASHEETS])
  )

  const byId = machinesById(machines)

  return tableOf(payload, DATASHEETS).map((row, index) => ({
    id: idOf(row),
    machine: machineNamed(row, byId),
    isComplete: complete[index] === true,
    row,
  }))
}

// The rules of P4.2 that read the machines too. That no two rows name the same one is
// the table's own rule.
export const datasheetProblems = (
  payload: JsonObject,
  { records }: Pick<Around, "records">
): FieldError[] =>
  sheetProblems(payload, machinesOf(records[EQUIPMENT_SCHEDULE]))

export const withoutDatasheet = (
  machines: readonly Machine[],
  sheets: readonly Datasheet[]
) => {
  const withOne = new Set(sheets.map(({ machine }) => machine?.id))

  return machines.filter(({ id }) => !withOne.has(id))
}

// The unit operations none of whose machines has a datasheet.
export const unitsWithoutDatasheet = (
  units: readonly string[],
  sheets: readonly Datasheet[]
) =>
  uncoveredUnits(
    units,
    sheets.flatMap(({ machine }) => machine ?? [])
  )

export const completeText = (sheets: readonly Datasheet[]) =>
  `${sheets.filter(({ isComplete }) => isComplete).length} of ${sheets.length}`

export function datasheetValues(
  payload: JsonObject,
  { records }: Pick<Around, "records">
): JsonObject {
  const schedule = records[EQUIPMENT_SCHEDULE]
  const sheets = datasheetsOf(payload, schedule)
  const custom = customMachinesOf(machinesOf(schedule))
  const without = withoutDatasheet(custom, sheets)

  return {
    [DATASHEETS]: sheets.map(({ row, machine, isComplete }) => ({
      ...row,
      name: machine?.name ?? NOTHING,
      complete: isComplete ? "Yes" : "No",
    })),
    customWithout:
      without.map(({ id, name }) => `${id}: ${name}`).join("\n") || "None",
    // One that names no machine yet is none.
    datasheetCount: String(
      sheets.filter(({ row }) => textOf(row[MACHINE])).length
    ),
    completeCount: completeText(sheets),
    customCovered: `${custom.length - without.length} of ${custom.length}`,
  }
}
