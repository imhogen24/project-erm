import type { JsonObject } from "../db/schema"
import {
  ACROSS,
  gridSourcesOf,
  isGridPick,
  itemGridOf,
  itemGridWorkedOf,
  pickText,
  workedKeyOf,
  type GridItem,
  type GridRow,
} from "../fields/item-grid"
import type { ItemGridField } from "../tools/define-tool"

import { CONCEPTS_ACROSS, EMPTY, type Section } from "./record-document"

const orEmpty = (text: string | undefined) =>
  text === undefined || text.trim() === "" ? EMPTY : text

const titleOf = ({ id, name }: GridItem) => (name === "" ? id : `${id} ${name}`)

// An item grid as plain tables. One cell for each item, such as the option picked for a
// function, prints the items beside each other, three to a table. More than one, such
// as Knowledge, Confidence and Believe, prints a table for each item, and then one of
// the rows' own last cells, such as Evidence, which are for all items.
export function itemGridSections(
  field: ItemGridField,
  values: JsonObject
): Section[] {
  const value = itemGridOf(values[field.key])
  const worked = itemGridWorkedOf(values[workedKeyOf(field)])
  const { items, rows } = gridSourcesOf(field, values)
  const { rows: from } = field

  const names = "from" in from ? from.from.shows : []

  const heading = "from" in from ? names.map(({ label }) => label) : ["No."]
  const before = field.before.map(({ label }) => label)
  const after = field.after.map(({ label }) => label)

  const fixed = "fixed" in from ? from.fixed : undefined

  if (fixed) {
    heading.push(
      `${field.rowName.one.charAt(0).toUpperCase()}${field.rowName.one.slice(1)}`
    )
  }

  const nameOf = (row: GridRow, index: number) =>
    "from" in from
      ? names.map(({ key }) => orEmpty(row.texts[key]))
      : [String(index + 1), ...(fixed ? [fixed[index]!] : [])]

  const own = (row: GridRow, columns: ItemGridField["before"]) =>
    columns.map(({ key, type }) => {
      if (type === "worked") {
        return orEmpty(worked.own?.[row.id]?.[key])
      }

      const held = value.own[row.id]?.[key]

      return held === undefined
        ? EMPTY
        : type === "percentage"
          ? `${held}%`
          : String(held)
    })

  const cellsOf = (item: GridItem, row: GridRow) =>
    field.cells.map((cell) => {
      if (cell.type === "worked") {
        return orEmpty(worked.cells[item.id]?.[row.id]?.[cell.key])
      }

      const held = value.cells[item.id]?.[row.id]?.[cell.key]

      return held === undefined
        ? EMPTY
        : isGridPick(held)
          ? pickText(held)
          : String(held)
    })

  // The rows the app works out under the others.
  const footOf = (item: GridItem) =>
    field.foot.map(({ key, label, across }) => {
      const foot = worked.foot[key]
      const held = foot?.items[item.id]

      return [
        label,
        ...heading.slice(1).map(() => ""),
        ...field.before.map((column) => foot?.own?.[column.key] ?? ""),
        ...field.cells.map(
          (cell, index) =>
            held?.[
              across && index === field.cells.length - 1 ? ACROSS : cell.key
            ] ?? ""
        ),
      ]
    })

  // The same under items that stand beside each other, one cell for each.
  const footAcross = (
    { key, label, across }: ItemGridField["foot"][number],
    shown: readonly GridItem[]
  ) => {
    const foot = worked.foot[key]

    const ownOf = (column: ItemGridField["before"][number]) =>
      foot?.own?.[column.key] ?? ""

    return [
      label,
      ...heading.slice(1).map(() => ""),
      ...field.before.map(ownOf),
      ...shown.map(
        ({ id }) =>
          foot?.items[id]?.[across ? ACROSS : field.cells[0]!.key] ?? ""
      ),
      ...field.after.map(ownOf),
    ]
  }

  if (items.length === 0 || rows.length === 0) {
    return [{ kind: "text", title: field.label, text: EMPTY }]
  }

  if (field.cells.length === 1) {
    const tables = Array.from(
      { length: Math.ceil(items.length / CONCEPTS_ACROSS) },
      (_, index) =>
        items.slice(index * CONCEPTS_ACROSS, (index + 1) * CONCEPTS_ACROSS)
    )

    return tables.map((shown, index) => ({
      kind: "table",
      title: index === 0 ? field.label : `${field.label}, continued`,
      columns: [...heading, ...before, ...shown.map(titleOf), ...after],
      rows: [
        ...rows.map((row, at) => [
          ...nameOf(row, at),
          ...own(row, field.before),
          ...shown.flatMap((item) => cellsOf(item, row)),
          ...own(row, field.after),
        ]),
        ...field.foot.map((foot) => footAcross(foot, shown)),
      ],
    }))
  }

  return [
    ...items.map((item): Section => ({
      kind: "table",
      title: `${field.label}: ${titleOf(item)}`,
      columns: [
        ...heading,
        ...before,
        ...field.cells.map(({ label }) => label),
      ],
      rows: [
        ...rows.map((row, index) => [
          ...nameOf(row, index),
          ...own(row, field.before),
          ...cellsOf(item, row),
        ]),
        ...footOf(item),
      ],
    })),
    ...(field.after.length > 0
      ? [
          {
            kind: "table" as const,
            title: `${field.label}: ${after.join(", ")}`,
            columns: [...heading, ...after],
            rows: rows.map((row, index) => [
              ...nameOf(row, index),
              ...own(row, field.after),
            ]),
          },
        ]
      : []),
  ]
}
