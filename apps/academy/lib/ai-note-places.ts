import type { JsonObject } from "@imhogen/engine/db/schema"
import { rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import {
  gridSourcesOf,
  isGridPick,
  itemGridOf,
  type GridAnswer,
  type GridRow,
} from "@imhogen/engine/fields/item-grid"
import { isUsed } from "@imhogen/engine/fields/used-cells"
import type {
  ItemGridField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import type { SuggestedCells, WarningPlace } from "@/db/ai-lists"
import { itemRowKey, otherHeldKey, secondRowKey } from "@/lib/ai-check"
import { screenTextIn } from "@/lib/ai-suggestions-shown"
import { tableOf } from "@/lib/gate"

// Where a note in an item grid is, what its place is called, and whether its cells still
// hold what the AI read. Pure, for the browser and the server. Knows no workbook.

type GridPlace = Extract<WarningPlace, { type: "gridCell" }>

type CellAt = { field: string; rowId: string; itemId?: string }

// What a cell of a grid holds, as it is sent: a pick by its text, as its letter may move.
export const gridCellText = (held: GridAnswer | undefined): string =>
  held === undefined ? "" : isGridPick(held) ? held.text.trim() : String(held)

// The name of a row whose words are typed or come from another table, "" for none.
function typedNameOf(field: ItemGridField, { texts }: GridRow): string {
  const key =
    "from" in field.rows
      ? field.rows.from.shows.at(-1)?.key
      : field.before.find(({ type }) => type === "text")?.key

  return (key === undefined ? "" : (texts[key] ?? "")).trim()
}

export const numberedRow = ({ rowName }: ItemGridField, index: number) =>
  `${rowName.one} ${index + 1}`

const capitalised = (words: string) =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`

function rowNameOf(
  field: ItemGridField,
  rowId: string,
  values: JsonObject
): string {
  const { rows } = gridSourcesOf(field, values)
  const index = rows.findIndex(({ id }) => id === rowId)
  const row = rows[index]

  return row ? typedNameOf(field, row) || numberedRow(field, index) : rowId
}

// "C2, Protect Limbs & Stop Drums", "C3, criterion 7, Confidence (C)" or "Criterion 2,
// Evidence". The one option an item takes in a row needs no name.
export function gridPlaceNames(
  field: ItemGridField,
  { itemId, rowId, column }: GridPlace,
  values: JsonObject
): string[] {
  const row = rowNameOf(field, rowId, values)

  const label = [...field.cells, ...field.before, ...field.after].find(
    ({ key }) => key === column
  )?.label

  const isOnlyPick = field.cells.length === 1 && field.cells[0]?.type === "pick"

  return itemId === ""
    ? [capitalised(row), label ?? column]
    : [itemId, row, ...(isOnlyPick ? [] : [label ?? column])]
}

// The second row of a place: its name in a grid, its ID in a table.
export function secondRowName(
  { field: key, rowId, label }: NonNullable<WarningPlace["secondRow"]>,
  tool: ToolDefinition,
  values: JsonObject
): string {
  const field = tool.fields.find((each) => each.key === key)

  return (
    label ??
    (field?.type === "itemGrid" ? rowNameOf(field, rowId, values) : rowId)
  )
}

// What a cell holds now, "" for an empty one, and undefined once its row or item is gone.
function textNow(
  tool: ToolDefinition,
  values: JsonObject,
  { field: key, rowId, itemId = "" }: CellAt,
  column: string
): string | undefined {
  const field = tool.fields.find((each) => each.key === key)

  if (field?.type === "itemGrid") {
    const { items, rows } = gridSourcesOf(field, values)
    const { own, cells } = itemGridOf(values[key])

    if (
      !rows.some(({ id }) => id === rowId) ||
      (itemId !== "" && !items.some(({ id }) => id === itemId))
    ) {
      return undefined
    }

    return itemId === "" || !field.cells.some((cell) => cell.key === column)
      ? String(own[rowId]?.[column] ?? "").trim()
      : gridCellText(cells[itemId]?.[rowId]?.[column])
  }

  if (field?.type !== "table") {
    return undefined
  }

  const idColumn = rowKeyColumn(field) ?? "id"

  const row = tableOf(values, key).find(
    (each) => screenTextIn(each, idColumn) === rowId
  )

  const cell = field.columns.find((each) => each.key === column)

  return row && (!cell || isUsed(cell, row) ? screenTextIn(row, column) : "")
}

const SECOND = secondRowKey("")

const ITEM = itemRowKey("")

const ELSEWHERE = otherHeldKey("")

// Whether every cell a note rests on holds what the AI read. For a note in a grid, or with
// its second row in another table. The next check judges what it rests on elsewhere.
export function isPlacedNoteActive(
  { place, held = {} }: { place: WarningPlace; held?: SuggestedCells },
  tool: ToolDefinition,
  values: JsonObject
): boolean {
  if (place.type === "table") {
    return true
  }

  const itemId = place.type === "gridCell" ? place.itemId : ""
  const field = tool.fields.find(({ key }) => key === place.field)

  const now = (key: string) => {
    if (key.startsWith(SECOND)) {
      return (
        place.secondRow &&
        textNow(
          tool,
          values,
          { ...place.secondRow, itemId },
          key.slice(SECOND.length)
        )
      )
    }

    if (key.startsWith(ITEM)) {
      return field?.type === "itemGrid"
        ? textNow(
            tool,
            values,
            { field: field.itemsFrom.field, rowId: itemId },
            key.slice(ITEM.length)
          )
        : undefined
    }

    return textNow(tool, values, { ...place, itemId }, key)
  }

  return Object.entries(held).every(
    ([key, was]) => key.startsWith(ELSEWHERE) || now(key) === was
  )
}
