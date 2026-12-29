import type { JsonObject } from "@imhogen/engine/db/schema"
import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { withOwnRows } from "@imhogen/engine/fields/own-rows"
import { keptRowCheck } from "@imhogen/engine/fields/row-options"
import { isUsed } from "@imhogen/engine/fields/used-cells"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf } from "@/lib/gate"

const text = z.string().catch("")

const number = z.number()

const percentage = z.number().min(0).max(100)

const day = z.iso.date()

const today = () => new Date().toISOString().slice(0, 10)

// Whether a cell of a column holds an answer the server would take, for each row. The
// options are those the column has now, plus any other row of the same table with a kept
// ID when the column uses `optionsFromKeptRows`, so a pick of a removed row is none. They
// are read once for all rows.
function answeredIn(
  columns: TableField["columns"],
  column: Column,
  rows: readonly JsonObject[]
): (row: JsonObject, rowIndex: number) => boolean {
  if (column.type === "number" || column.type === "currency") {
    return (row) => number.safeParse(row[column.key]).success
  }

  if (column.type === "percentage") {
    return (row) => percentage.safeParse(row[column.key]).success
  }

  // Once something is drawn or a picture is added. An empty canvas holds nothing.
  if (column.type === "drawing") {
    return (row) => drawingOfValue(row[column.key]) !== undefined
  }

  const writtenIn = (row: JsonObject) => text.parse(row[column.key]).trim()

  if (column.type === "date") {
    return (row) => {
      const written = writtenIn(row)

      return (
        day.safeParse(written).success &&
        !(column.notFuture && written > today())
      )
    }
  }

  if (column.type !== "select") {
    return (row) => writtenIn(row) !== ""
  }

  const options = new Set(
    column.multiple || column.storesId
      ? column.options.map(idOfOption)
      : column.options
  )

  const isRow = keptRowCheck(columns, column, rows)

  return (row, rowIndex) => {
    const written = writtenIn(row)
    const picks = column.multiple ? picksOf(written) : [written]

    return (
      picks.length > 0 &&
      picks.every((pick) => options.has(pick) || isRow(pick, rowIndex))
    )
  }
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

  const rows = tableOf(payload, table.key)

  const asked = columns
    .filter(
      ({ required, usedWhen, numbered, systemFilled }) =>
        (required || (usedWhen !== undefined && !usedWhen.mayStayEmpty)) &&
        !numbered &&
        !systemFilled
    )
    .map((column) => ({
      column,
      isAnswered: answeredIn(columns, column, rows),
    }))

  return rows.map((row, index) =>
    asked.every(
      ({ column, isAnswered }) => !isUsed(column, row) || isAnswered(row, index)
    )
  )
}
