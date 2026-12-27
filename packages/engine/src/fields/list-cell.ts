import { z } from "zod"

import { drawingValue, type DrawingValue } from "./drawing-value"
import type { Column } from "../tools/define-tool"

// A list cell, such as P4.1a's Principles and Organs: a growing list of
// items in one table cell, each an object of its parts, such as an
// option's name and picture.
export type ListColumn = Extract<Column, { type: "list" }>

export type ListItem = Record<string, string | DrawingValue>

const part = z.union([z.string(), drawingValue])

// The items a cell holds as saved or typed, each with only the parts it
// holds; anything else holds none. Parse a cell with it where it is read.
export const listItems = z
  .array(z.record(z.string(), part.optional().catch(undefined)))
  .catch([])
  .transform((held): ListItem[] =>
    held.map((item) =>
      Object.fromEntries(
        Object.entries(item).flatMap(([key, kept]) =>
          kept === undefined ? [] : [[key, kept]]
        )
      )
    )
  )

const words = z.string().catch("")

// The text an item holds in `key`, or "" when it holds none.
export function textPartOf(item: ListItem, key: string): string {
  return words.parse(item[key])
}

// The items a form holds as one text while it is open.
export function listItemsOfText(text: string | undefined): ListItem[] {
  if (!text) {
    return []
  }

  try {
    return listItems.parse(JSON.parse(text))
  } catch {
    return []
  }
}

// The letter of the item at `index`: A to Z, then AA, AB and on.
export function letterOf(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26))

  return index < 26
    ? letter
    : `${letterOf(Math.floor(index / 26) - 1)}${letter}`
}

// The mark of the item at `index`: 1, 2, 3 or A, B, C.
export function markOf(
  index: number,
  labels: ListColumn["labels"] = "letters"
): string {
  return labels === "numbers" ? String(index + 1) : letterOf(index)
}

// An item's label, its mark after the row's `labelAfter` cell, such as
// "2A" for the first option of FID 2, or "1" for a numbered item.
export function itemLabel(
  after: string | undefined,
  index: number,
  labels: ListColumn["labels"] = "letters"
): string {
  return `${after ?? ""}${markOf(index, labels)}`
}

// Whether a part holds nothing: an empty text, or no picture.
export function partIsBlank(held: ListItem[string] | undefined): boolean {
  const text = z.string().safeParse(held)

  return text.success ? text.data.trim() === "" : held === undefined
}

// Whether an item holds a picture, so removing it asks first.
export function itemHasDrawing(column: ListColumn, item: ListItem): boolean {
  return column.fields.some(
    (each) => each.type === "drawing" && !partIsBlank(item[each.key])
  )
}

// "Add at least 3 options."
export const tooFewItems = (least: number, itemName: string) =>
  `Add at least ${least} ${itemName}s.`

// How many items hold every required part.
export function filledItems(
  column: Pick<ListColumn, "fields">,
  held: readonly ListItem[]
): number {
  return held.filter((item) =>
    column.fields.every(
      (each) => !each.required || !partIsBlank(item[each.key])
    )
  ).length
}

// What stops a submit in one list cell: too few items (`leastItems`), no item at
// all, when the list is required, or an item missing a required part, each named
// by its label, such as "Option 2B needs a name".
export function unmetListCell(
  column: ListColumn,
  held: ListItem[],
  after: string | undefined
): string[] {
  const name = column.itemName
  const named = `${name.charAt(0).toUpperCase()}${name.slice(1)}`

  if (
    column.leastItems !== undefined &&
    filledItems(column, held) < column.leastItems
  ) {
    return [tooFewItems(column.leastItems, name)]
  }

  if (column.required && held.length === 0) {
    return [`Add at least one ${name}`]
  }

  return held.flatMap((item, index) =>
    column.fields
      .filter((each) => each.required && partIsBlank(item[each.key]))
      .map(
        (each) =>
          `${named} ${itemLabel(after, index, column.labels)} needs a ${each.label.toLowerCase()}`
      )
  )
}
