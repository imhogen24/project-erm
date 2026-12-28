import { z } from "zod"

import type { JsonObject } from "../db/schema"
import type {
  Column,
  Field,
  ItemGridField,
  TableField,
} from "../tools/define-tool"
import { itemGridOf } from "./item-grid"
import { keptColumnsOf, type KeptColumn } from "./kept-ids"

// Columns that something outside their table can lock (`lockedWhile`), such as the test
// results of Academy's prototype, which nobody types before the machine is safe, and whole
// grids that something outside them can lock. The form and the server share these.

// What a table's row or a record holds, as it is typed or kept.
type Held<Value> = Readonly<Record<string, Value>>

const rowsIn = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().catch("")

// What a cell holds, where an empty one holds what its column starts on.
const heldIn = <Value>(column: Column, row: Held<Value>) =>
  String(row[column.key] ?? "").trim() || (column.startsAs ?? "")

// The columns of a table that are locked while its lock fields hold these values.
export const lockedColumnsOf = <Value>(
  table: TableField,
  values: Held<Value>
): Column[] =>
  table.columns.filter(
    ({ lockedWhile }) =>
      lockedWhile !== undefined && text.parse(values[lockedWhile]) !== ""
  )

// Whether a row holds an answer in one of these columns. Such a row cannot be removed
// while they are locked.
export const holdsAnswer = <Value>(
  columns: readonly Column[],
  row: Held<Value>
) => columns.some((column) => heldIn(column, row) !== (column.startsAs ?? ""))

// Whether a grid is locked while its lock field holds this value.
export const isGridLocked = <Value>(
  { lockedWhile }: Pick<ItemGridField, "lockedWhile">,
  values: Held<Value>
) => lockedWhile !== undefined && text.parse(values[lockedWhile]) !== ""

// Whether the tool has a column or a grid that can be locked.
export const hasLocks = (fields: readonly Field[]) =>
  fields.some((field) =>
    field.type === "table"
      ? field.columns.some(({ lockedWhile }) => lockedWhile !== undefined)
      : field.type === "itemGrid" && field.lockedWhile !== undefined
  )

// Every answer of a grid with where it stands, in one order whatever the order they were
// typed in. An item or a row with no answer is not there.
function answersIn(value: JsonObject[string] | undefined): string {
  const { rows, own, cells } = itemGridOf(value)

  const said = [
    ...Object.entries(own).flatMap(([row, held]) =>
      Object.entries(held).map(([key, answer]) => ["own", row, key, answer])
    ),
    ...Object.entries(cells).flatMap(([item, byRow]) =>
      Object.entries(byRow).flatMap(([row, held]) =>
        Object.entries(held).map(([key, answer]) => [item, row, key, answer])
      )
    ),
  ]

  return JSON.stringify([
    rows ?? [],
    said.map((each) => JSON.stringify(each)).toSorted(),
  ])
}

// How the rows of a table are told apart: by the ID the app gave them, or by the one they
// have on the screen they follow.
const idColumnOf = (table: TableField, kept: readonly KeptColumn[]) =>
  kept.find((each) => each.table === table.key)?.column ??
  (table.rowsFrom?.tool === undefined ? undefined : table.rowsFrom.keyedBy)

// The locks a save would break, by the key of their field: a locked cell that changed in
// a row, found by its ID, one that is filled in in a new row, or a row with an answer in
// one that was removed, and any answer of a locked grid. Both are the answers as they are kept, with every ID given.
export function changedLocks(
  fields: readonly Field[],
  before: JsonObject,
  after: JsonObject
): string[] {
  const kept = keptColumnsOf(fields)
  const changed = new Set<string>()

  for (const field of fields) {
    if (field.type === "itemGrid") {
      if (
        field.lockedWhile !== undefined &&
        answersIn(before[field.key]) !== answersIn(after[field.key])
      ) {
        changed.add(field.lockedWhile)
      }

      continue
    }

    const id = field.type === "table" ? idColumnOf(field, kept) : undefined

    if (field.type !== "table" || id === undefined) {
      continue
    }

    const byId = (values: JsonObject) =>
      new Map(
        rowsIn.parse(values[field.key]).map((row) => [text.parse(row[id]), row])
      )

    const was = byId(before)
    const is = byId(after)

    for (const column of field.columns) {
      if (
        column.lockedWhile !== undefined &&
        [...new Set([...was.keys(), ...is.keys()])].some(
          (key) =>
            heldIn(column, was.get(key) ?? {}) !==
            heldIn(column, is.get(key) ?? {})
        )
      ) {
        changed.add(column.lockedWhile)
      }
    }
  }

  return [...changed]
}
