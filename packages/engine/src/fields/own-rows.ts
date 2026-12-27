import { z } from "zod"

import type {
  Column,
  DescribedSource,
  Field,
  TableField,
} from "../tools/define-tool"

import { isWaiting } from "./kept-ids"
import { listItems, unmetListCell } from "./list-cell"
import { describedOption, idOfOption, picksOf } from "./multi-pick"
import { goneRowPicks } from "./row-options"
import { isUsed } from "./used-cells"

type Values<Value> = Readonly<Record<string, Value>>

const rows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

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
export function withOwnRows<Of extends Field, Value>(
  field: Of,
  values: Values<Value>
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
              ...ownRowOptions(sourcesOf(column), values),
              ...column.options,
            ],
          }
        : column
    ),
  }
}

export const NOT_AN_OPTION = "is not one of the options"

export const tooFewRows = ({
  leastRows,
  leastRowsMessage,
}: Pick<TableField, "leastRows" | "leastRowsMessage">) =>
  leastRowsMessage ?? `Add at least ${leastRows} rows.`

type Problem = { field: string; message: string; row?: number; column?: string }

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
    ]
  })
}
