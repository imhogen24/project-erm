import { z } from "zod"

import type { Column } from "@/lib/tool-definition"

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
      const next = moved(z.string().catch("").parse(row[key]), prefix)

      return next === undefined ? [] : [[key, next] as const]
    })

    return [{ ...row, ...Object.fromEntries(changes) }]
  })
}
