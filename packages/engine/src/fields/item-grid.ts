import { z } from "zod"

import type { JsonValue } from "../db/schema"
import type { Field, ItemGridField } from "../tools/define-tool"

import { letterOf, listItems, textPartOf } from "./list-cell"
import { tooFewRows } from "./own-rows"
import { allowedScoreText } from "./score-grid"

// An item grid, such as the path, the Believe matrix and the Pugh matrix of Academy's
// concepts: its columns follow a list of items, and its rows are fixed, read from
// another table, or added by people. Every answer is held under its item's ID and its
// row's ID, so nothing that is added, removed or moved takes an answer with it. These
// are the parts the form, the server and the PDF share. Reading the items and rows of
// other tools is in records/item-grids.ts.

// An option as it was picked. Both are kept, so an option that was changed, moved or
// removed since is found.
export type GridPick = { letter: string; text: string }

export type GridAnswer = number | GridPick

type Own = Record<string, string | number>

export type ItemGridValue = {
  // The IDs of the rows people added, in their order. Left out for a grid whose rows
  // come from elsewhere, and while they are the ones it starts on.
  rows?: string[]
  // The cells of a row that belong to no item, by the row's ID and the cell's key.
  own: Record<string, Own>
  // By the item's ID, the row's ID and the cell's key.
  cells: Record<string, Record<string, Record<string, GridAnswer>>>
}

export type GridItem = { id: string; name: string }

export type GridRow = {
  id: string
  // What it shows of the table it was read from, or what people wrote in a row they
  // added, by column.
  texts: Record<string, string>
  options: GridPick[]
}

export type GridSources = { items: GridItem[]; rows: GridRow[] }

const pick = z.object({ letter: z.string(), text: z.string() })

const answer = z.union([z.number(), pick])

const ownCell = z.union([z.number(), z.string().min(1)])

// What a record holds that is well formed.
const wellFormed = <Held>(each: z.ZodType<Held>) =>
  z
    .record(z.string(), each.nullable().catch(null))
    .catch({})
    .transform((held): Record<string, Held> =>
      Object.fromEntries(
        Object.entries(held).flatMap(([key, value]) =>
          value === null ? [] : [[key, value] as const]
        )
      )
    )

// The same without what is empty.
const filled = <Held extends object>(each: z.ZodType<Held>) =>
  wellFormed(each).transform((held): Record<string, Held> =>
    Object.fromEntries(
      Object.entries(held).filter(([, value]) => Object.keys(value).length > 0)
    )
  )

const itemGridValue = z
  .object({
    rows: z.array(z.string()).optional().catch(undefined),
    own: filled(wellFormed(ownCell)),
    cells: filled(filled(wellFormed(answer))),
  })
  .catch({ own: {}, cells: {} })

// The value without what holds no answer. Anything malformed is left out.
export function itemGridOf<Value>(value: Value): ItemGridValue {
  const { rows, own, cells } = itemGridValue.parse(value)

  return { ...(rows && { rows }), own, cells }
}

type RowRules = Pick<ItemGridField, "rows">

// The rows a grid of added rows opens on. They need no save to be written in, so
// their IDs are the same every time.
const startingIds = (least: number): string[] =>
  Array.from({ length: least }, (_, index) => String(index + 1))

// The IDs of the rows of a grid people add rows to, at least `least`, in their order.
export const addedRowsOf = (
  { rows }: Pick<ItemGridValue, "rows">,
  least: number
): string[] => rows ?? startingIds(least)

// An ID for a row that is added. It is never one of a row that was removed.
export const newRowId = () => crypto.randomUUID()

// The value as it is saved, or undefined when there is nothing to save.
export function itemGridToSave(
  field: RowRules,
  value: ItemGridValue
): ItemGridValue | undefined {
  const { rows, own, cells } = itemGridOf(value)

  const starts =
    "added" in field.rows ? startingIds(field.rows.added.least) : []

  const isUntouched =
    rows === undefined ||
    (rows.length === starts.length &&
      rows.every((id, index) => id === starts[index]))

  if (
    isUntouched &&
    Object.keys(own).length === 0 &&
    Object.keys(cells).length === 0
  ) {
    return undefined
  }

  return { ...(!isUntouched && { rows }), own, cells }
}

const tableRows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

const text = z.string().catch("")

type Values<Value> = Readonly<Record<string, Value>>

const textOf = <Value>(row: Values<Value>, key: string) =>
  text.parse(row[key]).trim()

// The items of a grid, from the answers of the tool they are rows of. A row with no ID
// yet is none.
export const gridItemsIn = <Value>(
  { itemsFrom }: Pick<ItemGridField, "itemsFrom">,
  values: Values<Value>
): GridItem[] =>
  tableRows.parse(values[itemsFrom.field]).flatMap((row) => {
    const id = textOf(row, itemsFrom.column)

    return id === "" ? [] : [{ id, name: textOf(row, itemsFrom.describedBy) }]
  })

type RowsFrom = Extract<ItemGridField["rows"], { from: unknown }>["from"]

// The rows of a grid that are those of a table, with the options of each:
// an item of its list with no text is none, and keeps its letter.
export const gridRowsIn = <Value>(
  from: RowsFrom,
  values: Values<Value>
): GridRow[] =>
  tableRows.parse(values[from.field]).flatMap((row) => {
    const id = textOf(row, from.column)
    const { options } = from

    return id === ""
      ? []
      : [
          {
            id,
            texts: Object.fromEntries(
              from.shows.map(({ key }) => [key, textOf(row, key)])
            ),
            options: options
              ? listItems.parse(row[options.column]).flatMap((item, index) => {
                  const text = textPartOf(item, options.part).trim()

                  return text === "" ? [] : [{ letter: letterOf(index), text }]
                })
              : [],
          },
        ]
  })

// The items and the rows as the grid shows them: those the server read, those of the
// same record as `values` has them now, and the rows people added.
export function gridSourcesOf<Value>(
  field: Pick<ItemGridField, "key" | "itemsFrom" | "rows" | "sources">,
  values: Values<Value>
): GridSources {
  const { rows } = field

  const own = () => {
    if ("fixed" in rows) {
      return rows.fixed.map((_, index): GridRow => ({
        id: String(index + 1),
        texts: {},
        options: [],
      }))
    }

    if (!("added" in rows)) {
      return []
    }

    const value = itemGridOf(values[field.key])

    return addedRowsOf(value, rows.added.least).map((id): GridRow => ({
      id,
      texts: Object.fromEntries(
        Object.entries(value.own[id] ?? {}).map(([key, held]) => [
          key,
          String(held),
        ])
      ),
      options: [],
    }))
  }

  return {
    items:
      field.itemsFrom.tool === undefined
        ? gridItemsIn(field, values)
        : (field.sources?.items ?? []),
    rows:
      "from" in rows
        ? rows.from.tool === undefined
          ? gridRowsIn(rows.from, values)
          : (field.sources?.rows ?? [])
        : own(),
  }
}

// The value without the answers of an item or a row that is not among these.
export function withoutGone(
  value: ItemGridValue,
  { items, rows }: { items?: readonly string[]; rows?: readonly string[] }
): ItemGridValue {
  const among = (ids: readonly string[] | undefined) => {
    const known = ids && new Set(ids)

    return ([id]: [string, unknown]) => !known || known.has(id)
  }

  const [isItem, isRow] = [among(items), among(rows)]

  return {
    ...value,
    own: Object.fromEntries(Object.entries(value.own).filter(isRow)),
    cells: Object.fromEntries(
      Object.entries(value.cells)
        .filter(isItem)
        .map(([item, held]) => [
          item,
          Object.fromEntries(Object.entries(held).filter(isRow)),
        ])
    ),
  }
}

// Whether the grid's items, or its rows, are the rows of this table of its own record.
export const itemsFollow = (
  { itemsFrom }: Pick<ItemGridField, "itemsFrom">,
  table: string
) => itemsFrom.tool === undefined && itemsFrom.field === table

export const rowsFollow = ({ rows }: RowRules, table: string) =>
  "from" in rows && rows.from.tool === undefined && rows.from.field === table

// The value with other IDs for its rows. One that `idOf` does not know stays.
export const withRowIds = (
  value: ItemGridValue,
  idOf: (id: string) => string | undefined
): ItemGridValue => {
  const renamed = <Held>(held: Record<string, Held>) =>
    Object.fromEntries(
      Object.entries(held).map(([id, each]) => [idOf(id) ?? id, each])
    )

  return {
    ...value,
    own: renamed(value.own),
    cells: Object.fromEntries(
      Object.entries(value.cells).map(([item, held]) => [item, renamed(held)])
    ),
  }
}

// The same for its items.
export const withItemIds = (
  value: ItemGridValue,
  idOf: (id: string) => string | undefined
): ItemGridValue => ({
  ...value,
  cells: Object.fromEntries(
    Object.entries(value.cells).map(([id, held]) => [idOf(id) ?? id, held])
  ),
})

// A new row of the record has no ID until the save that gives it one, so the form sends
// its answers under its place, "#3", and the server puts the ID there
// (records/kept-ids.ts).
export const idAtPlace = (index: number) => `#${index}`

export function placeOf(id: string): number | undefined {
  return /^#\d+$/.test(id) ? Number(id.slice(1)) : undefined
}

export const isGridPick = (held: GridAnswer | undefined): held is GridPick =>
  pick.safeParse(held).success

// The number an answer is, if it is one.
export const gridNumber = (held: GridAnswer | undefined): number | undefined =>
  z.number().safeParse(held).data

// "A Nylon Bristle Brush Drum".
export const pickText = ({ letter, text }: GridPick) => `${letter} ${text}`

// Whether a pick is still one of its row's options, by letter and text.
export const isOffered = (
  row: Pick<GridRow, "options">,
  { letter, text }: GridPick
) => row.options.some((each) => each.letter === letter && each.text === text)

// Whether anything was answered for the item, or in the row.
export const hasAnswers = (value: ItemGridValue, item: string) =>
  Object.keys(value.cells[item] ?? {}).length > 0

export const isRowWritten = (value: ItemGridValue, row: string) =>
  value.own[row] !== undefined ||
  Object.values(value.cells).some((held) => held[row] !== undefined)

export const isGridWritten = ({ own, cells }: ItemGridValue) =>
  Object.keys(own).length > 0 || Object.keys(cells).length > 0

// Whether `text` may stand in a number's box as it is typed: what a score grid's box
// takes, a minus where the least value is below 0, and nothing that can never reach the
// least value, such as "0" for 1 to 5.
export const allowedNumberText = (
  text: string,
  bounds: { min: number; max: number; decimals: number }
) =>
  bounds.min < 0 && text.startsWith("-")
    ? allowedScoreText(text.slice(1), { ...bounds, max: -bounds.min })
    : allowedScoreText(text, bounds) && !(bounds.min >= 1 && /^[0.]/.test(text))

// "3 and 5", or "1, 2 and 4".
export const inWords = (names: readonly (string | number)[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

export type GridProblem = {
  field: string
  message: string
  // The row's place, for a cell. Without it, `column` is an item with answers missing.
  row?: number
  // The key of a cell of the row, or `gridCellKey` of an item's.
  column?: string
}

export const gridCellKey = (item: string, cell: string) => `${item} ${cell}`

// What is still missing or no longer there in a grid, beyond the app's own rules.
export function itemGridProblems<Value>(
  field: ItemGridField,
  values: Values<Value>
): GridProblem[] {
  const value = itemGridOf(values[field.key])
  const { items, rows } = gridSourcesOf(field, values)
  const at = { field: field.key }
  const { rows: from } = field

  // Nothing to answer yet: the screen it reads was not filled in.
  if (field.required && (items.length === 0 || rows.length === 0)) {
    return "added" in from && rows.length === 0
      ? [{ ...at, message: tooFewRows({ leastRows: from.added.least }) }]
      : [{ ...at, message: "Required" }]
  }

  const picks = field.cells.filter(({ type }) => type === "pick")
  const numbers = field.cells.filter(({ type }) => type === "number")

  return [
    ...("added" in from && rows.length < from.added.least
      ? [{ ...at, message: tooFewRows({ leastRows: from.added.least }) }]
      : []),
    ...rows.flatMap(({ id }, row) =>
      [...field.before, ...field.after].flatMap(({ key, required }) =>
        required && String(value.own[id]?.[key] ?? "").trim() === ""
          ? [{ ...at, row, column: key, message: "Required" }]
          : []
      )
    ),
    ...items.flatMap((item): GridProblem[] => {
      const held = value.cells[item.id] ?? {}

      // A grid that is not required may leave a number out. Its app says where one is
      // needed.
      const unscored = rows.flatMap(({ id }, row) =>
        !field.required ||
        numbers.every(({ key }) => gridNumber(held[id]?.[key]) !== undefined)
          ? []
          : [row + 1]
      )

      return [
        ...rows.flatMap((each, row) =>
          picks.flatMap(({ key }): GridProblem[] => {
            const picked = held[each.id]?.[key]
            const cell = { ...at, row, column: gridCellKey(item.id, key) }

            if (!isGridPick(picked)) {
              return [
                {
                  ...cell,
                  message: `${item.id}: choose an option for ${each.id}.`,
                },
              ]
            }

            return isOffered(each, picked)
              ? []
              : [
                  {
                    ...cell,
                    message: `${item.id}: the option for ${each.id} changed. Choose again.`,
                  },
                ]
          })
        ),
        ...(unscored.length > 0
          ? [
              {
                ...at,
                column: item.id,
                message:
                  "from" in from && from.from.tool === undefined
                    ? `${item.id}: fill in ${inWords(unscored.map((row) => rows[row - 1]!.id))}.`
                    : `${item.id}: score ${unscored.length === 1 ? field.rowName.one : field.rowName.many} ${inWords(unscored)}.`,
              },
            ]
          : []),
      ]
    }),
  ]
}

// What the app works out in a grid, as text. `own` by row and column, for the row's own
// columns that are `worked`; `cells` by item, row and cell; `foot` by
// its row: the value of each of the item's cells, or one for all of them under
// ACROSS, and that of the row's own cells.
export type ItemGridWorked = {
  own?: Record<string, Record<string, string>>
  cells: Record<string, Record<string, Record<string, string>>>
  foot: Record<
    string,
    {
      own?: Record<string, string>
      items: Record<string, Record<string, string>>
    }
  >
}

// The key of a value that stands across all cells of an item.
export const ACROSS = "across"

const texts = z.record(z.string(), z.string())

const worked = z
  .object({
    own: z.record(z.string(), texts).optional().catch(undefined),
    cells: z
      .record(z.string(), z.record(z.string(), texts))
      .catch({})
      .default({}),
    foot: z
      .record(
        z.string(),
        z.object({
          own: texts.optional(),
          items: z.record(z.string(), texts),
        })
      )
      .catch({})
      .default({}),
  })
  .catch({ cells: {}, foot: {} })

// Where the app's live values hold what they work out for a grid. Never the grid's own
// key, which holds the answers.
export const workedKeyOf = ({ key }: Pick<Field, "key">) => `${key}Worked`

export const itemGridWorkedOf = (
  value: JsonValue | undefined
): ItemGridWorked => worked.parse(value)

// Whether the app has a result in a grid nobody answers: one with only `worked` cells.
// "-" is what it says while it has none. A row's own column, such as a weight, stands
// there before anything is worked out, so it is no result.
export function isGridWorkedOut(
  { cells }: Pick<ItemGridField, "cells">,
  value: JsonValue | undefined
): boolean {
  const byItem = Object.values(itemGridWorkedOf(value).cells)

  return (
    cells.every(({ type }) => type === "worked") &&
    byItem
      .flatMap((rows) => Object.values(rows))
      .flatMap((held) => Object.values(held))
      .some((text) => text.trim() !== "" && text !== "-")
  )
}

// The grids of a tool.
export const itemGridsOf = (fields: readonly Field[]): ItemGridField[] =>
  fields.flatMap((field) => (field.type === "itemGrid" ? [field] : []))
