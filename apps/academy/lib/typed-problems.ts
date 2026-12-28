import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  gridSourcesOf,
  hasAnswers,
  isGridWritten,
  isRowWritten,
  itemGridOf,
  itemGridProblems,
  itemGridsOf,
} from "@imhogen/engine/fields/item-grid"
import { tableProblems, tooFewRows } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type {
  ItemGridField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import { tableOf } from "@/lib/gate"
import { problemsIn, type Around } from "@/lib/live-values"
import { isRowStarted } from "@/lib/started-rows"

// What is wrong in a grid as it is typed: what is wrong with a concept says so once something was answered
// for it, with a row once something was written there, and with the whole grid once
// anything was. A grid whose rows come from a table on the same screen already knows
// when a row asks for answers, so the app's own cell messages show even before that
// column has any value yet. The app's own words for a cell come first.
function gridProblems(
  field: ItemGridField,
  values: JsonObject,
  ofApp: readonly FieldError[]
): FieldError[] {
  const value = itemGridOf(values[field.key])
  const { items, rows } = gridSourcesOf(field, values)
  const { rows: from } = field

  const isShort = "added" in from && rows.length < from.added.least
  const fromOwnTable = "from" in from && from.from.tool === undefined

  const keep =
    (fromApp: boolean) =>
    ({ row, column = "", message }: FieldError) => {
      const item = items.find(
        ({ id }) => column === id || column.startsWith(`${id} `)
      )

      if (item) {
        return (fromApp && fromOwnTable) || hasAnswers(value, item.id)
      }

      if (row !== undefined) {
        return isRowWritten(value, rows[row]?.id ?? "")
      }

      return (
        isGridWritten(value) ||
        (isShort && message === tooFewRows({ leastRows: from.added.least }))
      )
    }

  return [
    ...ofApp.filter(keep(true)),
    ...itemGridProblems(field, values).filter(keep(false)),
  ]
}

// What a screen says is wrong as it is typed: what the server would refuse in its
// tables, then the rules of its own. A row nobody has written in says nothing yet,
// and neither does a table of only such rows, but the phase counts them all. All
// that is wrong with a whole table is one message under it.
export function typedProblems(
  toolId: string,
  values: JsonObject,
  { fields }: Pick<ToolDefinition, "fields">,
  around?: Around
): FieldError[] {
  const tables = new Map(
    fields.flatMap((field) =>
      field.type === "table"
        ? [
            [
              field.key,
              tableOf(values, field.key).map((row, index) =>
                isRowStarted(field, row, index)
              ),
            ] as const,
          ]
        : []
    )
  )

  const grids = itemGridsOf(fields)

  const inGrid = ({ field }: FieldError) =>
    grids.some(({ key }) => key === field)

  const ofApp = problemsIn(toolId, values, around)
  const own = ofApp.filter((problem) => !inGrid(problem))

  // The app's own words for a cell come first, as in a grid.
  const isSaid = ({ field, row, column }: FieldError) =>
    own.some(
      (each) =>
        row !== undefined &&
        each.field === field &&
        each.row === row &&
        each.column === column
    )

  const found = [
    ...tableProblems(fields, values).filter((problem) => !isSaid(problem)),
    ...own.filter(
      ({ field, row }) =>
        row !== undefined || (tables.get(field)?.includes(true) ?? true)
    ),
  ].filter(
    ({ field, row }) => row === undefined || (tables.get(field)?.[row] ?? true)
  )

  // By table, in the order they were found.
  const ofTables = new Map<string, string[]>()

  for (const { field, row, message } of found) {
    if (row === undefined) {
      ofTables.set(field, [...(ofTables.get(field) ?? []), message])
    }
  }

  return [
    ...grids.flatMap((grid) =>
      gridProblems(
        grid,
        values,
        ofApp.filter(({ field }) => field === grid.key)
      )
    ),
    ...found.filter(({ row }) => row !== undefined),
    ...[...ofTables].map(([field, messages]) => ({
      field,
      message: messages.join(" "),
    })),
  ]
}
