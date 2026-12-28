import type { JsonObject } from "@imhogen/engine/db/schema"
import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { withOwnRows } from "@imhogen/engine/fields/own-rows"
import { keptRowPicks } from "@imhogen/engine/fields/row-options"
import { isUsed } from "@imhogen/engine/fields/used-cells"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf } from "@/lib/gate"

const text = z.string().catch("")

const number = z.number()

const percentage = z.number().min(0).max(100)

const day = z.iso.date()

const today = () => new Date().toISOString().slice(0, 10)

// Whether a cell holds an answer the server would take. The options are those the
// column has now, plus any other row of the same table with a kept ID when the
// column uses `optionsFromKeptRows`, so a pick of a removed row is none.
function isAnswered(
  columns: TableField["columns"],
  column: Column,
  rows: readonly JsonObject[],
  rowIndex: number
): boolean {
  const value = rows[rowIndex]?.[column.key]

  if (column.type === "number" || column.type === "currency") {
    return number.safeParse(value).success
  }

  if (column.type === "percentage") {
    return percentage.safeParse(value).success
  }

  // Once something is drawn or a picture is added. An empty canvas holds nothing.
  if (column.type === "drawing") {
    return drawingOfValue(value) !== undefined
  }

  const written = text.parse(value).trim()

  if (column.type === "date") {
    return (
      day.safeParse(written).success && !(column.notFuture && written > today())
    )
  }

  if (column.type !== "select") {
    return written !== ""
  }

  const picks = column.multiple ? picksOf(written) : [written]

  const known = new Set([
    ...(column.multiple || column.storesId
      ? column.options.map(idOfOption)
      : column.options),
    ...(keptRowPicks(columns, column, rows, rowIndex) ?? []).map(
      ({ id }) => id
    ),
  ])

  return picks.length > 0 && picks.every((pick) => known.has(pick))
}

// For each row of a table, whether every required cell — and every cell with
// `usedWhen` that the row uses, unless it may stay empty — holds a valid answer. Its ID is no answer: a row
// with an ID and nothing else is not finished. Meant for a table of texts, numbers,
// amounts, percentages, dates, drawings and lists whose options are its own, another
// table's of the same record, another row of the same table (`optionsFromKeptRows`), or
// already filled in.
export function finishedRows(
  table: TableField,
  payload: JsonObject | undefined
): boolean[] {
  const { columns } = withOwnRows(table, payload ?? {})

  const asked = columns.filter(
    ({ required, usedWhen, numbered, systemFilled }) =>
      (required || (usedWhen !== undefined && !usedWhen.mayStayEmpty)) &&
      !numbered &&
      !systemFilled
  )

  const rows = tableOf(payload, table.key)

  return rows.map((row, index) =>
    asked.every(
      (column) =>
        !isUsed(column, row) || isAnswered(columns, column, rows, index)
    )
  )
}
