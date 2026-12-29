import { z } from "zod"

import type { JsonValue } from "../db/schema"
import type {
  Column,
  DescribedSource,
  Field,
  TableField,
} from "../tools/define-tool"

import { rowNumber } from "./fixed-rows"
import { isWaiting } from "./kept-ids"
import { listItems, unmetListCell } from "./list-cell"
import { describedOption, idOfOption, joinPicks, picksOf } from "./multi-pick"
import { goneRowPicks } from "./row-options"
import { isUsed } from "./used-cells"

type Values<Value> = Readonly<Record<string, Value>>

const cellsOf = z.record(z.string(), z.unknown()).catch({})

const rows = z.array(cellsOf).catch([])

const text = z.string().catch("")

type OwnSource = DescribedSource & { tool?: undefined }

const isOwn = (source: DescribedSource): source is OwnSource =>
  source.tool === undefined

// Whether a source lists the row: every row, or only those that hold its option
// (`onlyWhere`).
export const isListed = <Value>(
  { onlyWhere }: Pick<DescribedSource, "onlyWhere">,
  row: Values<Value>
) => !onlyWhere || row[onlyWhere.column] === onlyWhere.is

// The options a column takes from another table of the same record, such as the
// specifications in Academy's conflict log: each row by its ID and description.
// A row with no description, or no ID yet, is left out.
export function ownRowOptions<Value>(
  sources: readonly DescribedSource[],
  values: Values<Value>
): string[] {
  return sources.filter(isOwn).flatMap((source) =>
    rows.parse(values[source.field]).flatMap((row) => {
      const id = text.parse(row[source.column]).trim()
      const described = text.parse(row[source.describedBy]).trim()

      return isWaiting(id) || described === "" || !isListed(source, row)
        ? []
        : [describedOption(id, described)]
    })
  )
}

const sourcesOf = (column: Column): readonly DescribedSource[] =>
  column.type === "select" && Array.isArray(column.optionsFrom)
    ? column.optionsFrom
    : []

// The field with the record's own rows, as `values` holds them now, before the
// options its columns have from other tools. The same field when it lists none.
// `shown` is the same with the IDs that new rows show before their first save: a
// single pick (`storesId`) offers those rows too (`ownIdPicksOf`).
export function withOwnRows<Of extends Field, Value>(
  field: Of,
  values: Values<Value>,
  shown: Values<Value> = values
): Of {
  if (
    field.type !== "table" ||
    !field.columns.some((column) => sourcesOf(column).some(isOwn))
  ) {
    return field
  }

  return {
    ...field,
    columns: field.columns.map((column) =>
      column.type === "select" && sourcesOf(column).some(isOwn)
        ? {
            ...column,
            options: [
              ...ownRowOptions(
                sourcesOf(column),
                column.storesId ? shown : values
              ),
              ...column.options,
            ],
          }
        : column
    ),
  }
}

// A column with a single pick of the rows of other tables of the same record, held
// by their ID alone (`storesId`), such as the material of a load case.
export type OwnIdPick = {
  table: string
  column: string
  of: readonly string[]
}

export const ownIdPicksOf = (fields: readonly Field[]): OwnIdPick[] =>
  fields.flatMap((field) =>
    field.type !== "table"
      ? []
      : field.columns.flatMap((column) => {
          const of = sourcesOf(column)
            .filter(isOwn)
            .map((source) => source.field)

          return column.type === "select" && column.storesId && of.length > 0
            ? [{ table: field.key, column: column.key, of }]
            : []
        })
  )

// The same with every pick the server moves to a new row's ID: also several picks in
// one cell (`multiple`), and a pick of another row of the same table
// (`optionsFromKeptRows`). The form offers a new row only to a single pick, but an
// import can name one in any of them.
export type RowPick = OwnIdPick & { isMultiple?: boolean }

export const rowPicksOf = (fields: readonly Field[]): RowPick[] => [
  ...ownIdPicksOf(fields),
  ...fields.flatMap((field) =>
    field.type !== "table"
      ? []
      : field.columns.flatMap((column): RowPick[] => {
          if (column.type !== "select" || column.storesId) {
            return []
          }

          const of = column.optionsFromKeptRows
            ? [field.key]
            : column.multiple
              ? sourcesOf(column)
                  .filter(isOwn)
                  .map((source) => source.field)
              : []

          return of.length > 0
            ? [
                {
                  table: field.key,
                  column: column.key,
                  of,
                  isMultiple: column.multiple === true,
                },
              ]
            : []
        })
  ),
]

// What a cell holds once each pick in it is as `idOf` gives it, "" for one that names
// nothing any more. Undefined when `idOf` answers nothing for any of them.
export function movedPicks(
  held: string,
  isMultiple: boolean | undefined,
  idOf: (pick: string) => string | undefined
): string | undefined {
  if (!isMultiple) {
    return held === "" ? undefined : idOf(held)
  }

  const picks = picksOf(held).map((pick) => ({ pick, id: idOf(pick) }))

  return picks.every(({ id }) => id === undefined)
    ? undefined
    : joinPicks(
        picks.map(({ pick, id }) => id ?? pick).filter((pick) => pick !== "")
      )
}

// The rows of a table with each such pick as `idOf` gives it. A pick of a row that was
// added and not saved yet holds the row's stand-in, so it stays with that row whatever
// ID the save gives it. A pick `idOf` answers nothing for stays as it is.
export function withPickedIds<Cell>(
  picks: readonly RowPick[],
  table: string,
  rows: readonly Readonly<Record<string, Cell>>[],
  idOf: (held: string) => string | undefined
): Record<string, Cell | string>[] {
  const columns = picks.filter((pick) => pick.table === table)

  return rows.map((row) => ({
    ...row,
    ...Object.fromEntries(
      columns.flatMap(({ column, isMultiple }) => {
        const id = movedPicks(text.parse(row[column]), isMultiple, idOf)

        return id === undefined ? [] : [[column, id]]
      })
    ),
  }))
}

export const NOT_AN_OPTION = "is not one of the options"

export const tooFewRows = ({
  leastRows,
  leastRowsMessage,
}: Pick<TableField, "leastRows" | "leastRowsMessage">) =>
  leastRowsMessage ?? `Add at least ${leastRows} rows.`

type Problem = { field: string; message: string; row?: number; column?: string }

// What a table's `rowName` calls a row, or nothing for a table with none.
// A numbered column is named as it shows, such as D6.5.2a's "Item ID 2.0",
// since its number is never stored.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- parsed inside
export function rowNameOf(table: TableField, row: unknown, index: number) {
  const rule = table.rowName

  if (!rule) return undefined

  const numbered = table.columns.find((each) => each.key === rule.column)
  const rec = cellsOf.parse(row)
  const shown = numbered ? rowNumber(numbered, index, rec) : undefined

  if (shown !== undefined) {
    return isWaiting(shown) || shown === ""
      ? `${rule.fallback} ${index + 1}`
      : `${rule.fallback} ${shown}`
  }

  const value = text.parse(rec[rule.column]).trim()

  return value === "" ? `${rule.fallback} ${index + 1}` : value
}

// The rows that hold one value in a column whose values must differ, read trimmed and
// in any case: for each such value, all of them.
function rowsAlike<Value>(
  table: TableField,
  held: readonly Values<Value>[]
): { column: Column; rows: number[] }[] {
  return table.columns
    .filter((column) => column.unique)
    .flatMap((column) => {
      const byValue = Map.groupBy(held.keys(), (index) =>
        text.parse(held[index]![column.key]).trim().toLowerCase()
      )

      return [...byValue].flatMap(([value, alike]) =>
        value !== "" && alike.length > 1 ? [{ column, rows: alike }] : []
      )
    })
}

// The rows `repeatedValues` names, by their places. For whoever needs no words: those
// of a long table that says one thing in every row are longer than the table.
export const repeatedRows = <Value>(
  table: TableField,
  value: JsonValue | readonly Values<Value>[] | undefined
): ReadonlySet<number> =>
  new Set(rowsAlike(table, rows.parse(value)).flatMap((alike) => alike.rows))

// A column whose values must differ, such as D6.5.2's Part Number or
// Academy's CAD File Name: each row holding a value another row holds too,
// read trimmed and in any case, names the other rows.
export function repeatedValues<Value>(
  table: TableField,
  value: JsonValue | readonly Values<Value>[] | undefined
): Problem[] {
  const held = rows.parse(value)

  const nameOf = (index: number) =>
    rowNameOf(table, held[index], index) ?? `Row ${index + 1}`

  const order = new Map(table.columns.map(({ key }, index) => [key, index]))

  return rowsAlike(table, held)
    .flatMap(({ column, rows: alike }) => {
      const names = alike.map(nameOf)

      return alike.map((row, at) => ({
        field: table.key,
        row,
        column: column.key,
        message: `${names[at]}: the same ${column.label} as ${names.toSpliced(at, 1).join(", ")}`,
      }))
    })
    .toSorted(
      (one, other) =>
        order.get(one.column)! - order.get(other.column)! || one.row - other.row
    )
}

// What the server would refuse in the tables as they are typed: fewer rows than a
// table must have, a list with too few items or an empty one (`leastItems`), and a picked row, of this
// table or another, that is gone. The columns
// hold the options of the other tools as the page read them. An app shows these
// from its `problems` (packages/ui/src/components/record-app.tsx).
export function tableProblems<Value>(
  fields: readonly Field[],
  values: Values<Value>
): Problem[] {
  return fields.flatMap((field): Problem[] => {
    if (field.type !== "table") {
      return []
    }

    const held = rows.parse(values[field.key])

    const isShort =
      field.leastRows !== undefined && held.length < field.leastRows

    const { columns } = withOwnRows(field, values)

    const gone = columns.flatMap((column) => {
      if (
        column.type !== "select" ||
        (!column.multiple && !column.storesId) ||
        sourcesOf(column).length === 0
      ) {
        return []
      }

      const known = new Set(column.options.map(idOfOption))

      return held.flatMap((row, index) => {
        if (!isUsed(column, row)) {
          return []
        }

        const raw = text.parse(row[column.key]).trim()
        const picks = column.multiple ? picksOf(raw) : raw ? [raw] : []
        const missing = picks.filter((pick) => !known.has(pick))

        // One message under the cell, for the first that is gone.
        return missing.slice(0, 1).map((pick) => ({
          field: field.key,
          row: index,
          column: column.key,
          message: `${pick} ${NOT_AN_OPTION}`,
        }))
      })
    })

    const ownGone = goneRowPicks(columns, held).map(
      ({ row, column, pick }) => ({
        field: field.key,
        row,
        column,
        message: `${pick} ${NOT_AN_OPTION}`,
      })
    )

    const short = columns.flatMap((column) => {
      if (column.type !== "list" || column.leastItems === undefined) {
        return []
      }

      return held.flatMap((row, index) =>
        unmetListCell(
          column,
          listItems.parse(row[column.key]),
          text.parse(row[column.labelAfter ?? ""])
        )
          // One message under the cell, for the first thing that is wrong.
          .slice(0, 1)
          .map((message) => ({
            field: field.key,
            row: index,
            column: column.key,
            message,
          }))
      )
    })

    return [
      ...(isShort ? [{ field: field.key, message: tooFewRows(field) }] : []),
      ...gone,
      ...ownGone,
      ...short,
      ...repeatedValues(field, held),
    ]
  })
}
