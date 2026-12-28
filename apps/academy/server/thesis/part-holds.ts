import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import {
  gridSourcesOf,
  itemGridOf,
  itemGridWorkedOf,
  workedKeyOf,
} from "@imhogen/engine/fields/item-grid"
import { isKept } from "@imhogen/engine/fields/kept-ids"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { isUsed } from "@imhogen/engine/fields/used-cells"
import type {
  Column,
  Field,
  ItemGridField,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

const list = z.array(z.json())

const object = z.record(z.string(), z.json())

const rows = z.array(object.catch({})).catch([])

const text = z.string().catch("")

// An answer as stored: a file by its reference, never its name. Of a drawing only the
// picture, as people see no more of it.
function stored(value: JsonValue): JsonValue {
  const drawing = drawingOfValue(value)

  if (drawing) {
    return drawing.image
  }

  const items = list.safeParse(value)

  if (items.success) {
    return items.data.map(stored)
  }

  const held = object.safeParse(value)

  return held.success
    ? Object.fromEntries(
        Object.entries(held.data).map(([key, each]) => [key, stored(each)])
      )
    : value
}

// A pick that is stored by its ID, with the words of the row it names. The options hold
// those that were approved.
function cellOf(column: Column, value: JsonValue): JsonValue {
  if (
    column.type !== "select" ||
    !Array.isArray(column.optionsFrom) ||
    !(column.multiple || column.storesId)
  ) {
    return stored(value)
  }

  const held = text.parse(value).trim()
  const picks = column.multiple ? picksOf(held) : held ? [held] : []

  return picks.map(
    (pick) => column.options.find((each) => idOfOption(each) === pick) ?? pick
  )
}

// The cells people read in a table, by their columns' keys: not what the definition
// fixes, a row's place, or a cell its row does not use.
function tableHolds(
  { columns, fixedRows }: TableField,
  value: JsonValue | undefined
): JsonObject[] {
  const held = rows.parse(value).map((row, index) =>
    Object.fromEntries(
      columns.flatMap((column) => {
        const cell = row[column.key]

        return cell === undefined ||
          cell === null ||
          cell === "" ||
          fixedRows?.[index]?.[column.key] !== undefined ||
          (column.numbered !== undefined && !isKept(column)) ||
          !isUsed(column, row)
          ? []
          : [[column.key, cellOf(column, cell)] as const]
      })
    )
  )

  // An empty row at the end says nothing. One between others keeps its place.
  const last = held.findLastIndex((row) => Object.keys(row).length > 0)

  return held.slice(0, last + 1)
}

// A grid with the items and rows it follows, also those of other screens, and what the
// app works out in it. Rows go by their place: the ID of an added one is never shown.
function gridHolds(field: ItemGridField, values: JsonObject): JsonObject {
  const value = itemGridOf(values[field.key])
  const worked = itemGridWorkedOf(values[workedKeyOf(field)])
  const sources = gridSourcesOf(field, values)

  return {
    items: sources.items.map(({ id, name }) => ({ id, name })),
    rows: sources.rows.map(({ id, texts }) => ({
      ...("from" in field.rows && { texts }),
      own: { ...value.own[id], ...worked.own?.[id] },
      cells: sources.items.map((item) => ({
        held: value.cells[item.id]?.[id] ?? {},
        worked: worked.cells[item.id]?.[id] ?? {},
      })),
    })),
    foot: Object.fromEntries(
      Object.entries(worked.foot).map(([key, { own, items }]) => [
        key,
        { own: own ?? {}, items },
      ])
    ),
  }
}

function fieldHolds(field: Field, values: JsonObject): JsonValue {
  switch (field.type) {
    case "table":
      return tableHolds(field, values[field.key])
    case "itemGrid":
      return gridHolds(field, values)
    default:
      return stored(values[field.key] ?? null)
  }
}

// What a part of a screen says, as data: the worked answers of these fields by their
// keys, and never a label, a title, a format or how the engine draws them. So a review
// of a chapter stays when a release only words or draws a part in another way. `tool` and
// `values` are as `drawnPartsOf` takes them.
export const holdsOf = (
  tool: Pick<ToolDefinition, "fields">,
  values: JsonObject,
  keys: readonly string[]
): JsonObject =>
  Object.fromEntries(
    tool.fields
      .filter(({ key }) => keys.includes(key))
      .map((field) => [field.key, fieldHolds(field, values)])
  )
