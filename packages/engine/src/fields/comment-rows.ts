import { z } from "zod"

import type { Field, TableField } from "../tools/define-tool"

import { isWaiting, keptColumnsOf } from "./kept-ids"

// Which rows of a table a comment can be put on, and what each is known by. A row
// known only by its place never is one: its comments would move to another row
// once it is removed. The server finds the rows with this
// (comments/comment-rows.ts), and the table on the screen its buttons.

export type NamedRow = {
  // Stays the same as long as the row is there, and is never another row's.
  key: string
  // What the screen calls it now.
  name: string
}

const text = z.string().catch("")

const cells = z.record(z.string(), z.unknown()).catch({})

// A row by its text, or by its place while that is empty, such as "Row 3".
export const rowNameAt = (shown: string, index: number) =>
  shown.trim() || `Row ${index + 1}`

// The column of a table that holds what its rows are known by: the kept ID, the
// ID of the row it was read from (`rowsFrom`), or the first fixed value. Undefined
// for a table that takes no comments: one whose rows are known only by their
// place, or one the app fills in whole.
export function rowKeyColumn(field: TableField): string | undefined {
  if (field.readOnly || field.systemFilled) {
    return undefined
  }

  const [kept] = keptColumnsOf([field])

  return (
    kept?.column ??
    field.rowsFrom?.keyedBy ??
    field.columns.find(({ key }) => field.fixedRows?.[0]?.[key] !== undefined)
      ?.key
  )
}

// Each row of the field with its key and name, in the order of `rows`, or
// undefined for one that takes no comment, such as one that waits for its ID.
export function namedRows<Value>(
  field: Field,
  rows: readonly Readonly<Record<string, Value>>[]
): (NamedRow | undefined)[] {
  // The criteria are the definition's. The value holds only what was scored.
  if (field.type === "scoreGrid") {
    return field.rows.map((criterion, index) => ({
      key: criterion,
      name: rowNameAt(criterion, index),
    }))
  }

  // The rows as the grid shows them, each with its ID (fields/item-grid.ts).
  if (field.type === "itemGrid") {
    const { rows: from } = field

    return rows.map((row, index) => {
      const id = text.parse(row.id)

      return {
        key: id,
        name:
          "fixed" in from
            ? rowNameAt(from.fixed[index] ?? "", index)
            : "from" in from
              ? id
              : rowNameAt(
                  text.parse(
                    cells.parse(row.texts)[field.before[0]?.key ?? ""]
                  ),
                  index
                ),
      }
    })
  }

  const column = field.type === "table" ? rowKeyColumn(field) : undefined

  if (field.type !== "table" || !column) {
    return []
  }

  const isGiven = keptColumnsOf([field]).length > 0 || field.rowsFrom

  return rows.map((row, index) => {
    const key = isGiven
      ? text.parse(row[column])
      : (field.fixedRows?.[index]?.[column] ?? "")

    return isWaiting(key) ? undefined : { key, name: rowNameAt(key, index) }
  })
}
