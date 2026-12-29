import { z } from "zod"

import type { Column, TableField } from "../tools/define-tool"

import { isKept, isWaiting } from "./kept-ids"
import { describedOption } from "./multi-pick"

// The options one fixed row of a column offers of its own (`rowOptions`),
// such as T3.D4.8a's Created or Pending, or D10.6's Verified or Not verified
// in a text column. Undefined for a row with none, or an empty entry.
export function rowOptionsAt(
  column: Column,
  rowIndex: number
): string[] | undefined {
  const own =
    column.type === "select" || column.type === "text"
      ? column.rowOptions?.[rowIndex]
      : undefined

  return own && own.length > 0 ? own : undefined
}

// What a select listing the other rows of its table (`optionsFromRows`)
// offers in one row: its own options, such as "None", then every other row
// by its place after the prefix, such as "Task 1", "Task 2".
export function rowPickOptions(
  column: Column,
  rowIndex: number,
  rowCount: number
): string[] | undefined {
  if (column.type !== "select" || !column.optionsFromRows) {
    return undefined
  }

  const { prefix } = column.optionsFromRows

  return [
    ...column.options,
    ...Array.from({ length: rowCount }, (_, index) => index).flatMap((index) =>
      index === rowIndex ? [] : [`${prefix}${index + 1}`]
    ),
  ]
}

// Whether such a select may pick a value in a row, for whoever asks it of every row: the
// list is made once.
export function rowPickCheck(
  column: Column,
  rowCount: number
): (pick: string, rowIndex: number) => boolean {
  const own = new Set(column.type === "select" ? column.options : [])
  // For no row, so every place is on it.
  const all = rowPickOptions(column, rowCount, rowCount) ?? []
  const first = all.length - rowCount

  const places = new Map(
    all.slice(first).map((option, index) => [option, index])
  )

  return (pick, rowIndex) => {
    const place = places.get(pick)

    return own.has(pick) || (place !== undefined && place !== rowIndex)
  }
}

const text = z.string().catch("")

type Row<Value> = Readonly<Record<string, Value>>

// Every row with an ID and a name, for a select that picks its rows by their kept ID
// (`optionsFromKeptRows`). Undefined for any other column.
function keptRows<Value>(
  columns: TableField["columns"],
  column: Column,
  rows: readonly Row<Value>[]
): { index: number; id: string; named: string }[] | undefined {
  const ids = columns.find(isKept)

  if (column.type !== "select" || !column.optionsFromKeptRows || !ids) {
    return undefined
  }

  const { describedBy } = column.optionsFromKeptRows

  return rows.flatMap((row, index) => {
    const id = text.parse(row[ids.key])
    const named = text.parse(row[describedBy]).trim()

    return isWaiting(id) || named === "" ? [] : [{ index, id, named }]
  })
}

// What such a select offers in one row: every other of those rows, as the ID stored
// and the words the list shows, "SID-01: Load Tubers".
export const keptRowPicks = <Value>(
  columns: TableField["columns"],
  column: Column,
  rows: readonly Row<Value>[],
  rowIndex: number
): { id: string; option: string }[] | undefined =>
  keptRows(columns, column, rows)?.flatMap(({ index, id, named }) =>
    index === rowIndex ? [] : [{ id, option: describedOption(id, named) }]
  )

// Whether such a select may pick an ID in a row, for whoever asks it of every row: the
// table is read once.
export function keptRowCheck<Value>(
  columns: TableField["columns"],
  column: Column,
  rows: readonly Row<Value>[]
): (pick: string, rowIndex: number) => boolean {
  const places = Map.groupBy(
    keptRows(columns, column, rows) ?? [],
    ({ id }) => id
  )

  return (pick, rowIndex) => {
    const [first, second] = places.get(pick) ?? []

    return (
      second !== undefined || (first !== undefined && first.index !== rowIndex)
    )
  }
}

// Each pick of another row by its kept ID that names no row to pick: one that was
// removed, one with no name, or the row itself.
export function goneRowPicks<Value>(
  columns: TableField["columns"],
  rows: readonly Row<Value>[]
): { row: number; column: string; pick: string }[] {
  return columns.flatMap((column) => {
    if (column.type !== "select" || !column.optionsFromKeptRows) {
      return []
    }

    const isRow = keptRowCheck(columns, column, rows)

    return rows.flatMap((row, index) => {
      const pick = text.parse(row[column.key])

      return pick === "" || column.options.includes(pick) || isRow(pick, index)
        ? []
        : [{ row: index, column: column.key, pick }]
    })
  })
}

// A table's rows with one removed, each pick of another row still naming
// the same row: a pick of the removed row is cleared, and a pick of a row
// after it moves up one, such as "Task 3" becoming "Task 2".
export function withoutRow<Cell>(
  columns: readonly Column[],
  rows: readonly Record<string, Cell | string>[],
  removed: number
): Record<string, Cell | string>[] {
  const picks = columns.flatMap((column) =>
    column.type === "select" && column.optionsFromRows
      ? [{ key: column.key, prefix: column.optionsFromRows.prefix }]
      : []
  )

  // The pick a row's cell becomes: the removed row cleared, a later row
  // moved up one; any other value kept.
  const moved = (value: string, prefix: string) => {
    const place = Number(value.slice(prefix.length))

    if (!value.startsWith(prefix) || !Number.isInteger(place)) {
      return undefined
    }

    if (place === removed + 1) {
      return ""
    }

    return place > removed + 1 ? `${prefix}${place - 1}` : undefined
  }

  return rows.flatMap((row, index) => {
    if (index === removed) {
      return []
    }

    const changes = picks.flatMap(({ key, prefix }) => {
      const next = moved(text.parse(row[key]), prefix)

      return next === undefined ? [] : [[key, next] as const]
    })

    return [{ ...row, ...Object.fromEntries(changes) }]
  })
}
