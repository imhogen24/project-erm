import { z } from "zod"

import type { JsonObject } from "../db/schema"
import { rowPicksOf, withPickedIds } from "../fields/own-rows"
import { isUsed } from "../fields/used-cells"
import {
  idOfNumber,
  isWaiting,
  keptColumnsOf,
  numberOfId,
  numbersFor,
} from "../fields/kept-ids"
import type { ToolDefinition } from "../tools/define-tool"
import {
  itemGridOf,
  itemGridsOf,
  itemGridToSave,
  itemsFollow,
  placeOf,
  rowsFollow,
  withItemIds,
  withoutGone,
  withRowIds,
} from "../fields/item-grid"
import { tools } from "../tools/registry"

import { ValidationError, WRONG_ID, type FieldError } from "./validate"

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().catch("")

const number = z.number().catch(0)

// What giving IDs reads of a definition, whether or not it is registered.
type Kept = Pick<ToolDefinition, "fields">

const definitionOf = (toolId: string): Kept =>
  tools.getTool(toolId) ?? { fields: [] }

// The values with an ID in every row of each table that keeps them. A row that
// was saved before sends its ID back, wherever it was moved to. A row with none, or
// with the form's stand-in for one, is new and gets the next number, in the order
// the new rows were added. Any other ID, or one twice, is refused, so an ID never
// changes its meaning.
export const withGivenIds = (
  toolId: string,
  stored: JsonObject | undefined,
  values: JsonObject
): JsonObject => withIdsGivenBy(definitionOf(toolId), stored, values)

// The same for a definition the caller holds, registered as a tool or not.
export function withIdsGivenBy(
  { fields }: Kept,
  stored: JsonObject | undefined,
  values: JsonObject
): JsonObject {
  const next = { ...values }
  const errors: FieldError[] = []

  // The ID each new row gets, by the stand-in it was sent with.
  const given = new Map<string, string>()

  for (const kept of keptColumnsOf(fields)) {
    const { table, column, keptIn } = kept

    const idsNow = rowsOf
      .parse(stored?.[table])
      .map((row) => text.parse(row[column]))

    // Not with `Math.max` of them all, which cannot take as many as a table may have.
    const last = idsNow.reduce(
      (highest, id) => Math.max(highest, numberOfId(kept, id)),
      number.parse(stored?.[keptIn])
    )

    const known = new Set(idsNow)
    const seen = new Set<string>()

    const sent = rowsOf.parse(values[table])
    const ids = sent.map((row) => text.parse(row[column]))
    const numbers = numbersFor(ids, last)

    const rows = sent.map((row, index) => {
      const number = numbers.get(index)

      if (number !== undefined) {
        const id = idOfNumber(kept, number)

        given.set(ids[index]!, id)

        return { ...row, [column]: id }
      }

      const id = ids[index]!

      if (!known.has(id) || seen.has(id)) {
        errors.push({ field: table, row: index, column, message: WRONG_ID })
      }

      seen.add(id)

      return row
    })

    const highest = last + numbers.size

    if (values[table] !== undefined) {
      next[table] = rows
    }

    // The answers of a grid whose items or rows are these rows: those of a new row take
    // its ID, and those of a row that is gone go with it.
    for (const grid of itemGridsOf(fields)) {
      const isItems = itemsFollow(grid, table)
      const isRows = rowsFollow(grid, table)

      if ((isItems || isRows) && values[grid.key] !== undefined) {
        const ids = rows.map((row) => text.parse(row[column]))

        const idOf = (id: string) => {
          const place = placeOf(id)

          return place === undefined ? id : ids[place]
        }

        const held = itemGridOf(next[grid.key])
        const named = isItems ? withItemIds(held, idOf) : held

        const value = withoutGone(isRows ? withRowIds(named, idOf) : named, {
          ...(isItems && { items: ids }),
          ...(isRows && { rows: ids }),
        })

        const kept = itemGridToSave(grid, value)

        if (kept) {
          next[grid.key] = kept
        } else {
          delete next[grid.key]
        }
      }
    }

    if (highest > 0) {
      next[keptIn] = highest
    }
  }

  if (errors.length > 0) {
    throw new ValidationError(errors)
  }

  // A pick of a new row takes the ID that row got. One of a new row that was removed
  // before it was saved names nothing, so it is empty.
  const picks = rowPicksOf(fields)

  for (const table of new Set(picks.map((pick) => pick.table))) {
    if (next[table] !== undefined) {
      next[table] = withPickedIds(
        picks,
        table,
        rowsOf.parse(next[table]),
        (held) => (isWaiting(held) ? (given.get(held) ?? "") : undefined)
      )
    }
  }

  return next
}

// The IDs of the rows as they were saved, by table, for the form that sent them.
// Undefined for a tool that keeps none.
export const givenIdsOf = (
  toolId: string,
  payload: JsonObject
): Record<string, string[]> | undefined =>
  idsGivenBy(definitionOf(toolId), payload)

// The same for a definition the caller holds, registered as a tool or not.
export function idsGivenBy(
  { fields }: Kept,
  payload: JsonObject
): Record<string, string[]> | undefined {
  const kept = keptColumnsOf(fields)

  return kept.length === 0
    ? undefined
    : Object.fromEntries(
        kept.map(({ table, column }) => [
          table,
          rowsOf.parse(payload[table]).map((row) => text.parse(row[column])),
        ])
      )
}

// The payload without the highest numbers given, which are the app's own count
// and no answer: they are never listed as a change between two versions.
export function withoutLastNumbers(
  toolId: string,
  payload: JsonObject
): JsonObject {
  const counts = new Set(
    keptColumnsOf(tools.getTool(toolId)?.fields ?? []).map(
      ({ keptIn }) => keptIn
    )
  )

  return counts.size === 0
    ? payload
    : Object.fromEntries(
        Object.entries(payload).filter(([key]) => !counts.has(key))
      )
}

// An older copy of a record's answers with the highest numbers given since, for a
// record that gets the copy back: an ID given after the copy was made is never given
// again, though its row is gone.
export function withLastNumbersOf(
  toolId: string,
  copy: JsonObject,
  now: JsonObject
): JsonObject {
  const kept = keptColumnsOf(tools.getTool(toolId)?.fields ?? [])

  return {
    ...copy,
    ...Object.fromEntries(
      kept.flatMap(({ keptIn }) => {
        const last = Math.max(
          number.parse(copy[keptIn]),
          number.parse(now[keptIn])
        )

        return last > 0 ? [[keptIn, last]] : []
      })
    ),
  }
}

// The values with every cell its row's choice does not use left out
// (`usedWhen`), such as the second number of an "At least" target.
export function withoutUnusedCells(
  toolId: string,
  values: JsonObject
): JsonObject {
  const next = { ...values }

  for (const field of tools.getTool(toolId)?.fields ?? []) {
    if (
      field.type !== "table" ||
      values[field.key] === undefined ||
      !field.columns.some((column) => column.usedWhen)
    ) {
      continue
    }

    next[field.key] = rowsOf.parse(values[field.key]).map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) =>
          isUsed(
            field.columns.find((column) => column.key === key),
            row
          )
        )
      )
    )
  }

  return next
}
