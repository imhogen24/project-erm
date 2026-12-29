import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridSourcesOf, itemGridOf } from "@imhogen/engine/fields/item-grid"
import type { ItemGridField } from "@imhogen/engine/tools/define-tool"

import type { GridCheckRule, SentGrid, SentGridRow } from "@/lib/ai-check"
import { gridCellText, numberedRow } from "@/lib/ai-note-places"

import { onOneLine, withoutMarks } from "./part-marks"

// What is sent of an item grid: the rows with an answer in a cell its rule names, each with
// its own cells and those of every item. Totals and what the app works out never are.

export type GridMaterial = {
  grid: SentGrid
  lines: string[]
  sentTexts: string[]
  studentTexts: string[]
  // As a Why may name them, with and without a capital.
  rowNames: string[]
  labels: string[]
}

const line = (
  kind: string,
  { key, label }: { key: string; label: string },
  value: string,
  item?: string
) => {
  const at = item === undefined ? "" : `${item} | `

  return value === ""
    ? `[${at}empty: ${key} | ${label}]`
    : `[${at}${kind}: ${key} | ${label}]\n${withoutMarks(value)}`
}

export function sentGridOf(
  field: ItemGridField,
  values: JsonObject,
  { shows = [], own = [], cells = [] }: GridCheckRule
): GridMaterial {
  const { items, rows } = gridSourcesOf(field, values)
  const value = itemGridOf(values[field.key])
  const { rows: from } = field

  const shown = "from" in from ? from.from.shows : []

  // Never what the app works out.
  const ownColumns = [...field.before, ...field.after].filter(
    ({ key, type }) => own.includes(key) && type !== "worked"
  )

  const itemCells = field.cells.filter(
    ({ key, type }) => cells.includes(key) && type !== "worked"
  )

  const material: GridMaterial = {
    grid: {
      items: items.map(({ id }) => id),
      ...(field.itemsFrom.tool === undefined && {
        itemsTable: field.itemsFrom.field,
      }),
      rows: [],
    },
    lines: [],
    sentTexts: [],
    studentTexts: [],
    rowNames: [],
    labels: [...ownColumns, ...itemCells].map(({ label }) => label),
  }

  const sentRows: SentGridRow[] = []

  for (const [index, { id, texts }] of rows.entries()) {
    const name = "from" in from ? id : numberedRow(field, index)
    const fixed = "fixed" in from ? (from.fixed[index] ?? "") : ""

    const row: SentGridRow = {
      key: id,
      name,
      shows: Object.fromEntries(shows.map((key) => [key, texts[key] ?? ""])),
      own: Object.fromEntries(
        ownColumns.map(({ key }) => [
          key,
          String(value.own[id]?.[key] ?? "").trim(),
        ])
      ),
      cells: Object.fromEntries(
        items.map((item) => [
          item.id,
          Object.fromEntries(
            itemCells.map(({ key }) => [
              key,
              gridCellText(value.cells[item.id]?.[id]?.[key]),
            ])
          ),
        ])
      ),
    }

    const typed = [
      ...Object.values(row.own),
      ...Object.values(row.cells).flatMap((held) => Object.values(held)),
    ].filter((text) => text !== "")

    if (typed.length === 0) {
      continue
    }

    const read = Object.values(row.shows).filter((text) => text !== "")

    sentRows.push(row)
    material.studentTexts.push(...typed, ...read)
    material.sentTexts.push(...typed, ...read, ...(fixed ? [fixed] : []))
    material.rowNames.push(
      name,
      `${name.charAt(0).toUpperCase()}${name.slice(1)}`
    )
    material.lines.push(
      [
        `### row: ${name}`,
        ...(fixed ? [`[fixed]\n${fixed}`] : []),
        ...shown.flatMap((column) =>
          shows.includes(column.key)
            ? [line("fixed", column, onOneLine(row.shows[column.key]))]
            : []
        ),
        ...ownColumns.map((column) =>
          line("text", column, row.own[column.key] ?? "")
        ),
        ...items.flatMap((item) =>
          itemCells.map((cell) =>
            line(
              cell.type,
              cell,
              onOneLine(row.cells[item.id]?.[cell.key]),
              item.id
            )
          )
        ),
      ].join("\n")
    )
  }

  return { ...material, grid: { ...material.grid, rows: sentRows } }
}
