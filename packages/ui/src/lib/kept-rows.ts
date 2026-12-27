import { z } from "zod"

import { isWaiting, type KeptColumn } from "@imhogen/engine/fields/kept-ids"
import type { FormValues } from "@imhogen/engine/fields/values"

// The rows of a table whose IDs the server gives as it saves
// (@imhogen/engine/fields/kept-ids). A row added on the screen holds a stand-in
// until the save that gives it one returns. More may be typed, added or removed
// meanwhile, so an answer is matched by the stand-in and never by the row's place.

// The ID of each stand-in that has one.
export type GivenIds = ReadonlyMap<string, string>

const text = z.string().catch("")

const tableRows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const rowsOf = (values: FormValues, table: string) =>
  tableRows.parse(values[table])

// The values as the server takes them: each stand-in is its ID, or left out while
// it has none.
export function withKnownIds(
  kept: readonly KeptColumn[],
  values: FormValues,
  given: GivenIds
): FormValues {
  const next = { ...values }

  for (const { table, column } of kept) {
    if (values[table] === undefined) {
      continue
    }

    // SAFETY: the table's own rows, with one text cell replaced or left out.
    next[table] = rowsOf(values, table).map((row) => {
      const id = text.parse(row[column])

      return isWaiting(id)
        ? Object.fromEntries(
            Object.entries({ ...row, [column]: given.get(id) }).filter(
              ([, cell]) => cell !== undefined
            )
          )
        : row
    }) as FormValues[string]
  }

  return next
}

// The IDs known once these values are saved, `saved` being those of its rows in
// their order.
export function learnIds(
  kept: readonly KeptColumn[],
  sent: FormValues,
  saved: Readonly<Record<string, readonly string[]>>,
  given: GivenIds
): GivenIds {
  const learnt = kept.flatMap(({ table, column }) =>
    rowsOf(sent, table).flatMap((row, index) => {
      const id = text.parse(row[column])
      const answer = saved[table]?.[index]

      return id !== "" && isWaiting(id) && answer !== undefined
        ? [[id, answer] as const]
        : []
    })
  )

  return new Map([...given, ...learnt])
}
