import type { JsonObject } from "@imhogen/engine/db/schema"
import { describedOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { ABOVE_ZERO, resultText } from "@/lib/calculations"
import { WHOLE_NUMBER } from "@/lib/definitive-spec"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import {
  limitOf,
  NOT_SET,
  numberText,
  rounded,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { MASTER_BOM } from "@/lib/tool-id"
import { leftText } from "@/lib/total-within"
import { BUY, MAKE, YES } from "@/workbooks/02E/lists"
import { changesTable, partsTable } from "@/workbooks/02E/tables"

// The sums, totals and rules of Master BOM (02E-P6.1), on the page as it is
// typed, on the server, in the checks G-5.1 to G-5.4, and for later phases.
// Everything here is a pure function of saved answers and project limits.

const numberIn = z.number().optional().catch(undefined)

const text = z.string().catch("")

const textIn = (row: JsonObject | undefined, key: string) =>
  text.parse(row?.[key]).trim()

const validWholeAbove0 = (value: JsonObject[string] | undefined) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 && Number.isInteger(num) ? num : undefined
}

const validAbove0 = (value: JsonObject[string] | undefined) => {
  const num = numberIn.parse(value)

  return num !== undefined && num > 0 ? num : undefined
}

const budgetLimit = limitOf("budget_cap")

const massLimit = limitOf("max_dry_mass")

const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const ghsLineText = (value: number) => `GHS ${money.format(value)}`

// A mass with three decimals at most, or up to six for one so small that three would
// say 0, such as 0.0004.
export function massText(value: number): string {
  const short = Number(value.toFixed(3))

  return numberText(short === 0 ? value : short)
}

// Keys repeated across rows of a table (case-insensitive, trimmed).
function duplicateKeys(rows: readonly JsonObject[], key: string): Set<string> {
  const counts = new Map<string, number>()

  for (const row of rows) {
    const value = textIn(row, key).toLowerCase()

    if (value !== "") {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
  }

  return new Set(
    [...counts.entries()].flatMap(([value, count]) =>
      count > 1 ? [value] : []
    )
  )
}

// Quantity times unit mass, rounded to six decimals, or undefined while either is
// missing or invalid.
export function lineMassOf(row: JsonObject): number | undefined {
  const qty = validWholeAbove0(row.quantity)
  const unitMass = validAbove0(row.unitMass)

  return qty === undefined || unitMass === undefined
    ? undefined
    : rounded(qty * unitMass)
}

// Quantity times unit cost, rounded to two decimals, or undefined while either is
// missing or invalid.
export function lineCostOf(row: JsonObject): number | undefined {
  const qty = validWholeAbove0(row.quantity)
  const unitCost = validAbove0(row.unitCost)

  return qty === undefined || unitCost === undefined
    ? undefined
    : Math.round(rounded(qty * unitCost * 100)) / 100
}

export type PartState = {
  id: string
  partNumber: string
  name: string
  subAssembly: string
  level: string
  quantity?: number
  makeBuy: string
  material: string
  unitMass?: number
  totalMass?: number
  unitCost?: number
  totalCost?: number
  document: string
  isComplete: boolean
}

export function partsOf(payload: JsonObject | undefined): PartState[] {
  const rows = tableOf(payload, partsTable.key)
  const finished = finishedRows(partsTable, payload)
  const duplicates = duplicateKeys(rows, "partNumber")

  return rows.map((row, index) => {
    const partNumber = textIn(row, "partNumber")
    const quantity = validWholeAbove0(row.quantity)
    const unitMass = validAbove0(row.unitMass)
    const unitCost = validAbove0(row.unitCost)
    const totalMass = lineMassOf(row)
    const totalCost = lineCostOf(row)

    const isComplete =
      finished[index]! &&
      quantity !== undefined &&
      unitMass !== undefined &&
      unitCost !== undefined &&
      !duplicates.has(partNumber.toLowerCase())

    return {
      id: textIn(row, "id"),
      partNumber,
      name: textIn(row, "name"),
      subAssembly: textIn(row, "subAssembly"),
      level: textIn(row, "level"),
      quantity,
      makeBuy: textIn(row, "makeBuy"),
      material: textIn(row, "material"),
      unitMass,
      totalMass,
      unitCost,
      totalCost,
      document: textIn(row, "document"),
      isComplete,
    }
  })
}

// Total dry mass (kg) rounded to six decimals, or undefined when there are no parts.
export function partsMassOf(
  payload: JsonObject | undefined
): number | undefined {
  const rows = tableOf(payload, partsTable.key)

  if (rows.length === 0) {
    return undefined
  }

  return rounded(rows.reduce((sum, row) => sum + (lineMassOf(row) ?? 0), 0))
}

// Total BOM cost (GHS) rounded to six decimals, or undefined when there are no parts.
export function partsCostOf(
  payload: JsonObject | undefined
): number | undefined {
  const rows = tableOf(payload, partsTable.key)

  if (rows.length === 0) {
    return undefined
  }

  return rounded(rows.reduce((sum, row) => sum + (lineCostOf(row) ?? 0), 0))
}

export type PartsTotals = {
  parts: number
  made: number
  bought: number
  pieces: number
  totalMass: number
  madeCost: number
  boughtCost: number
  totalCost: number
  massLeft: string
  budgetLeft: string
}

// Totals of the Master BOM for the screen, gate checks and later phases.
export function partsTotalsOf(
  payload: JsonObject | undefined,
  limits: LimitsNow
): PartsTotals {
  const parts = partsOf(payload)
  const namedCount = parts.filter(({ name }) => name !== "").length
  const made = parts.filter(({ makeBuy }) => makeBuy === MAKE).length
  const bought = parts.filter(({ makeBuy }) => makeBuy === BUY).length

  const pieces = parts.reduce((sum, { quantity }) => sum + (quantity ?? 0), 0)

  const totalMass = partsMassOf(payload) ?? 0

  const madeCost = rounded(
    parts.reduce(
      (sum, { makeBuy, totalCost }) =>
        sum + (makeBuy === MAKE ? (totalCost ?? 0) : 0),
      0
    )
  )

  const boughtCost = rounded(
    parts.reduce(
      (sum, { makeBuy, totalCost }) =>
        sum + (makeBuy === BUY ? (totalCost ?? 0) : 0),
      0
    )
  )

  const totalCost = partsCostOf(payload) ?? 0

  return {
    parts: namedCount,
    made,
    bought,
    pieces,
    totalMass,
    madeCost,
    boughtCost,
    totalCost,
    massLeft: leftText(
      "max_dry_mass",
      totalMass,
      limits.max_dry_mass,
      massText
    ),
    budgetLeft: leftText("budget_cap", totalCost, limits.budget_cap),
  }
}

export type CarriedHotspot = {
  id: string
  hotspot: string
  change: string
}

export type SimulationChangeRow = {
  hotspot: string
  modification: string
  partsChanged: string[]
  inPartsList: boolean
  isComplete: boolean
}

export type SimulationChanges = {
  hotspots: CarriedHotspot[]
  rows: SimulationChangeRow[]
  missingHotspots: string[]
  notInPartsList: string[]
  inPartsListCount: number
}

// The hotspots carried over from 02D-P4.3 through the hidden inherited field.
export function carriedHotspotsOf(
  payload: JsonObject | undefined
): CarriedHotspot[] {
  return tableOf(payload, "hotspots").flatMap((row) => {
    const id = textIn(row, "id")
    const hotspot = textIn(row, "hotspot")

    return id !== "" && hotspot !== ""
      ? [{ id, hotspot, change: textIn(row, "change") }]
      : []
  })
}

const changesWithHotspots = (
  hotspots: readonly CarriedHotspot[]
): TableField => {
  const options = hotspots.map(({ id, hotspot }) =>
    describedOption(id, hotspot)
  )

  return {
    ...changesTable,
    columns: changesTable.columns.map((column) =>
      column.type === "select" && column.key === "hotspot"
        ? { ...column, options }
        : column
    ),
  }
}

export function simulationChangesOf(
  payload: JsonObject | undefined
): SimulationChanges {
  const hotspots = carriedHotspotsOf(payload)
  const hotspotById = new Map(hotspots.map((each) => [each.id, each]))

  const bomPartIds = new Set(
    partsOf(payload).flatMap(({ id, name }) =>
      id !== "" && name !== "" ? [id] : []
    )
  )

  const rawRows = tableOf(payload, changesTable.key)
  const finished = finishedRows(changesWithHotspots(hotspots), payload)
  const duplicates = duplicateKeys(rawRows, "hotspot")

  const rows: SimulationChangeRow[] = rawRows.map((row, index) => {
    const hotspot = textIn(row, "hotspot")
    const picked = hotspotById.get(hotspot)
    const partsChanged = picksOf(textIn(row, "partsChanged"))
    const partsValid = partsChanged.every((id) => bomPartIds.has(id))

    const isComplete =
      finished[index]! &&
      picked !== undefined &&
      partsValid &&
      !duplicates.has(hotspot.toLowerCase())

    return {
      hotspot,
      modification: picked?.change ?? "",
      partsChanged,
      inPartsList: isComplete && row.inPartsList === YES,
      isComplete,
    }
  })

  const missingHotspots: string[] = []
  const notInPartsList: string[] = []
  let inPartsListCount = 0
  const rowsOf = Map.groupBy(rows, ({ hotspot }) => hotspot)

  for (const { id } of hotspots) {
    const matches = rowsOf.get(id) ?? []

    if (matches.length === 0) {
      missingHotspots.push(id)
    } else if (matches.length === 1 && matches[0]!.inPartsList) {
      inPartsListCount += 1
    } else {
      notInPartsList.push(id)
    }
  }

  return {
    hotspots,
    rows,
    missingHotspots,
    notInPartsList,
    inPartsListCount,
  }
}

export function masterBomValues(
  typed: JsonObject,
  { limits, records }: Pick<Around, "limits" | "records">
): JsonObject {
  // Somebody who only reads gets no answers before the first save, and then the
  // hotspots are only in what the screen copies from the fourth phase.
  const payload: JsonObject =
    typed.hotspots === undefined
      ? { ...typed, hotspots: records[MASTER_BOM]?.hotspots ?? [] }
      : typed

  const parts = partsOf(payload)
  const totals = partsTotalsOf(payload, limits)
  const changes = simulationChangesOf(payload)

  const cap = limits.budget_cap
  const maxMass = limits.max_dry_mass

  return {
    parts: parts.map(({ totalMass, totalCost }) => ({
      totalMass: totalMass === undefined ? "" : resultText(totalMass),
      totalCost: totalCost === undefined ? "" : ghsLineText(totalCost),
    })),
    partsCount: String(totals.parts),
    madeCount: String(totals.made),
    boughtCount: String(totals.bought),
    piecesCount: String(totals.pieces),
    totalMass: `${massText(totals.totalMass)} kg`,
    maxDryMass: maxMass === null ? NOT_SET : withUnit(massLimit, maxMass),
    massLeft: totals.massLeft,
    madeCost: withUnit(budgetLimit, totals.madeCost),
    boughtCost: withUnit(budgetLimit, totals.boughtCost),
    totalCost: withUnit(budgetLimit, totals.totalCost),
    budgetCap: cap === null ? NOT_SET : withUnit(budgetLimit, cap),
    budgetLeft: totals.budgetLeft,
    changes: changes.rows.map(({ modification }) => ({
      modification,
    })),
    changesInPartsList: `${changes.inPartsListCount} of ${changes.hotspots.length}`,
  }
}

// What is wrong beyond the cells' own rules: non-whole or non-positive Qty,
// and non-positive Unit Mass or Unit Cost. Duplicates, removed picks and fewer
// than 18 rows are reported by the engine's tableProblems.
export function masterBomProblems(payload: JsonObject): FieldError[] {
  return tableOf(payload, partsTable.key).flatMap((row, index) => {
    const errors: FieldError[] = []

    const qty = numberIn.parse(row.quantity)

    if (qty !== undefined) {
      if (qty <= 0) {
        errors.push({
          field: partsTable.key,
          row: index,
          column: "quantity",
          message: ABOVE_ZERO,
        })
      } else if (!Number.isInteger(qty)) {
        errors.push({
          field: partsTable.key,
          row: index,
          column: "quantity",
          message: WHOLE_NUMBER,
        })
      }
    }

    const unitMass = numberIn.parse(row.unitMass)

    if (unitMass !== undefined && unitMass <= 0) {
      errors.push({
        field: partsTable.key,
        row: index,
        column: "unitMass",
        message: ABOVE_ZERO,
      })
    }

    const unitCost = numberIn.parse(row.unitCost)

    if (unitCost !== undefined && unitCost <= 0) {
      errors.push({
        field: partsTable.key,
        row: index,
        column: "unitCost",
        message: ABOVE_ZERO,
      })
    }

    return errors
  })
}
