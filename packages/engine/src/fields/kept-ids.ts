import { z } from "zod"

import type { Column, Field, TableField } from "../tools/define-tool"

// A numbered column can keep its IDs (`numbered` with `keptIn`), such as
// LP-001 of Academy's requirements: the server gives a row its ID when the row
// is first saved and stores it, so removing a row changes no other's, and a
// removed ID is never given again. These are the parts the form and the server
// share; giving the IDs is in records/kept-ids.ts.

const text = z.string().catch("")

export type KeptColumn = {
  table: string
  column: string
  prefix: string
  digits: number
  // The hidden number field that holds the highest number given so far.
  keptIn: string
}

function keptColumnIn(table: TableField): KeptColumn | undefined {
  for (const { key, numbered } of table.columns) {
    if (numbered instanceof Object && "keptIn" in numbered && numbered.keptIn) {
      const { prefix, digits, keptIn } = numbered

      return { table: table.key, column: key, prefix, digits, keptIn }
    }
  }

  return undefined
}

// The kept columns of a tool, one for each of its tables that has one.
export const keptColumnsOf = (fields: readonly Field[]): KeptColumn[] =>
  fields.flatMap((field) =>
    field.type === "table" ? (keptColumnIn(field) ?? []) : []
  )

export const isKept = (column: Column): boolean =>
  column.numbered instanceof Object &&
  "keptIn" in column.numbered &&
  column.numbered.keptIn !== undefined

// "LP-013" for 13.
export const idOfNumber = (
  { prefix, digits }: Pick<KeptColumn, "prefix" | "digits">,
  number: number
) => `${prefix}${String(number).padStart(digits, "0")}`

// 13 for "LP-013", and 0 for anything that is not such an ID.
export function numberOfId({ prefix }: Pick<KeptColumn, "prefix">, id: string) {
  const digits = id.startsWith(prefix) ? id.slice(prefix.length) : ""

  return /^\d+$/.test(digits) ? Number(digits) : 0
}

// A row the form added holds one of these in place of its ID until the save that
// gives it one returns. It never leaves the browser.
const WAITING = "new:"

let added = 0

export const waitingId = () => `${WAITING}${++added}`

export const isWaiting = (id: string) => id === "" || id.startsWith(WAITING)

// What each row shows: its ID, or for a row that waits for one, the ID the next
// save gives it. `last` is the highest number given so far.
export function shownIds<Value>(
  kept: KeptColumn,
  rows: readonly Readonly<Record<string, Value>>[],
  last: number
): string[] {
  let next = last

  return rows.map((row) => {
    const id = text.parse(row[kept.column])

    return isWaiting(id) ? idOfNumber(kept, ++next) : id
  })
}
