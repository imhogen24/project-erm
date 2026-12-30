import type { KeptColumn } from "@imhogen/engine/fields/kept-ids"
import type { FormValues } from "@imhogen/engine/fields/values"
import { isSameAnswer } from "@imhogen/ui/lib/form-steps"
import { rowsOf } from "@imhogen/ui/lib/kept-rows"

// The cells undo never touches, such as the supervisor's sign-off of a question: what was
// decided there is no typing, so only the person themselves takes it back.

export type LeftCell = {
  table: string
  column: string
  // What it says in a row that an undo brings back.
  otherwise: string
}

// Whether two answers of a field differ in nothing but such cells.
export function isSameButLeft<Answer>(
  leaves: readonly LeftCell[],
  field: string,
  one: Answer,
  other: Answer
): boolean {
  const columns = leaves.flatMap(({ table, column }) =>
    table === field ? [column] : []
  )

  if (columns.length === 0) {
    return isSameAnswer(one, other)
  }

  const without = (answer: Answer) =>
    // SAFETY: what a form holds is plain data.
    rowsOf({ [field]: answer } as FormValues, field).map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) => !columns.includes(key))
      )
    )

  return isSameAnswer(without(one), without(other))
}

// What a step held, with such cells as the form has them now. A row is found by its ID.
export function withLeftCells<Values extends object>(
  leaves: readonly LeftCell[],
  kept: readonly KeptColumn[],
  held: Values,
  now: Values
): Values {
  // SAFETY: what a form holds is plain data.
  const next = { ...held } as FormValues

  for (const { table, column, otherwise } of leaves) {
    const id = kept.find((each) => each.table === table)?.column

    if (id === undefined || next[table] === undefined) {
      continue
    }

    // SAFETY: as above.
    const rowsNow = rowsOf(now as FormValues, table)

    // SAFETY: the table's own rows, with one text cell replaced.
    next[table] = rowsOf(next, table).map((row) => ({
      ...row,
      [column]:
        rowsNow.find((each) => each[id] === row[id])?.[column] ?? otherwise,
    })) as FormValues[string]
  }

  // SAFETY: the same keys, each with its own kind of value.
  return next as Values
}
