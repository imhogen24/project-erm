import { z } from "zod"

import type { JsonObject, JsonValue } from "../db/schema"
import { standInOf } from "../fields/computed-columns"
import { conceptGridOf, conceptNameAt } from "../fields/concept-grid"
import { fixedValue } from "../fields/fixed-rows"
import {
  gridCellKey,
  gridNumber,
  gridSourcesOf,
  isGridWritten,
  itemGridOf,
} from "../fields/item-grid"
import { listItems, partIsBlank, type ListItem } from "../fields/list-cell"
import { isGridLocked, lockedColumnsOf } from "../fields/locked-columns"
import { rowPreviewsOf } from "../fields/pdf-preview"
import { groupTitle, scoreGridOf } from "../fields/score-grid"
import { shownFields } from "../fields/skippable"
import { isUnneededCell } from "../fields/unneeded-rows"
import { cellLabel, isSystemCell, isUsed } from "../fields/used-cells"
import {
  isWritten,
  type Column,
  type Field,
  type ItemGridField,
  type TableField,
  type ToolDefinition,
} from "../tools/define-tool"

import { inOneLine, rowNamesOf, rowsIn } from "./error-words"
import { blankRowPlaces, type FieldError } from "./validate"

// What looks unfinished in the answers of a tool although nothing refuses it: a text that
// says TBD, and what may stay empty and is. It informs, and blocks nothing.

export const looseEndKinds = [
  "placeholder",
  "emptyField",
  "emptyColumn",
] as const

export type LooseEndKind = (typeof looseEndKinds)[number]

export type LooseEnd = {
  kind: LooseEndKind
  // In words, such as 'Background Context: says "TBD"'.
  text: string
}

type Of = {
  tool: Pick<ToolDefinition, "fields" | "reviewFields">
  values: JsonObject
  // What the app works out beside them, for what it locks.
  live: JsonObject
  // Whether an answer is wrong or missing, so it is not said again.
  isMissing: (field: string, row?: number, column?: string) => boolean
}

const text = z.string().catch("")

const blank = z.union([
  z.undefined(),
  z.null(),
  z.string().trim().length(0),
  z.array(z.unknown()).length(0),
])

const isBlank = (value: JsonValue | undefined) => blank.safeParse(value).success

const empty = (where: string): LooseEnd => ({
  kind: "emptyField",
  text: `${where}: empty`,
})

function placeholderIn(
  where: string,
  value: JsonValue | undefined
): LooseEnd[] {
  const words = standInOf(text.parse(value))

  return words === undefined
    ? []
    : [{ kind: "placeholder", text: `${where}: says "${words}"` }]
}

// One row for a column, however many of its cells are empty. `among` are the rows whose
// cell people may fill.
const emptyIn = (where: string, count: number, among: number): LooseEnd[] =>
  count === 0
    ? []
    : [
        {
          kind: "emptyColumn",
          text: `${where}: empty in ${count} of ${among} ${among === 1 ? "row" : "rows"}`,
        },
      ]

// The column's label, after its table's where another table of the screen has a column
// that is called the same.
function columnName(
  { tool }: Of,
  field: Pick<TableField | ItemGridField, "key" | "label">,
  label: string
) {
  const isShared = tool.fields.some(
    (other) =>
      other.key !== field.key &&
      (other.type === "table"
        ? other.columns.some((column) => column.label === label)
        : other.type === "itemGrid"
          ? [...other.before, ...other.after].some(
              (column) => column.label === label
            )
          : other.label === label)
  )

  return isShared ? inOneLine(field.label, label) : label
}

// Whether a person typed, or could type, this cell: not what the app fills in, fixes or
// shows, and not one its row does not use.
function isTyped(
  field: TableField,
  column: Column,
  row: JsonObject,
  index: number
): boolean {
  const { keptRows } = field

  const isKept =
    keptRows?.locked.includes(column.key) === true &&
    (keptRows.only === true || index < (keptRows.count ?? 0))

  const isRowLabel =
    column.key === field.columns[0]?.key &&
    (field.prefilledRows ?? field.lockedRows)?.[index] !== undefined

  return (
    isUsed(column, row) &&
    !isSystemCell(column, row) &&
    fixedValue(field, index, column.key) === undefined &&
    !isKept &&
    !isRowLabel &&
    rowPreviewsOf(column.rowPreviews?.[index]).length === 0 &&
    !isUnneededCell(field, index, column)
  )
}

// Whether a cell that is not always needed applies in this row: one that is needed only
// for another answer does not without it, and neither does one that waits for a pick.
function applies(column: Column, row: JsonObject): boolean {
  if (
    column.requiredWhen &&
    row[column.requiredWhen.column] !== column.requiredWhen.is
  ) {
    return false
  }

  return !(
    "dependsOn" in column &&
    column.dependsOn !== undefined &&
    isBlank(row[column.dependsOn])
  )
}

// Whether a column may stay empty in every row that uses it. An unticked box is an
// answer, so it is never empty.
const mayStayEmpty = (column: Column) =>
  !column.required &&
  !column.requiredUnless &&
  !(column.usedWhen && !column.usedWhen.mayStayEmpty) &&
  !(column.type === "list" && column.leastItems !== undefined) &&
  column.type !== "boolean"

function isEmptyCell(column: Column, value: JsonValue | undefined): boolean {
  if (column.type === "list") {
    return listItems
      .parse(value)
      .every((item) => column.fields.every(({ key }) => partIsBlank(item[key])))
  }

  return column.type === "checklist" ? isUnanswered(value) : isBlank(value)
}

const isUnanswered = (value: JsonValue | undefined) =>
  Object.keys(z.record(z.string(), z.boolean()).catch({}).parse(value))
    .length === 0

const isWrittenItem = (item: ListItem) =>
  Object.values(item).some((part) => !partIsBlank(part))

function cellPlaceholders(
  column: Column,
  value: JsonValue | undefined,
  where: string
): LooseEnd[] {
  if (column.type === "text" || column.type === "longText") {
    return placeholderIn(where, value)
  }

  if (column.type !== "list") {
    return []
  }

  // One for a cell, for the first item that says so.
  return listItems
    .parse(value)
    .flatMap((item) =>
      column.fields.flatMap(({ key, type }) =>
        type === "drawing" ? [] : placeholderIn(where, text.parse(item[key]))
      )
    )
    .slice(0, 1)
}

function tableEnds(field: TableField, of: Of): LooseEnd[] {
  if (field.readOnly || field.workedOut) {
    return []
  }

  const blanks = blankRowPlaces(field, of.values[field.key] ?? null)
  const all = rowsIn(of.values[field.key])
  const names = rowNamesOf(field, all)

  const rows = all.flatMap((row, index) =>
    blanks.includes(index) ? [] : [{ row, index }]
  )

  if (rows.length === 0) {
    const mayAdd = !field.rowsFrom || field.rowsFrom.addRows === true

    return field.required || !mayAdd || of.isMissing(field.key)
      ? []
      : [empty(field.label)]
  }

  const locked = lockedColumnsOf(field, of.live).map(({ key }) => key)

  return field.columns
    .filter((column) => isWritten(column) && !column.hidden)
    .flatMap((column) => {
      const typed = rows.filter(({ row, index }) =>
        isTyped(field, column, row, index)
      )

      const isMissing = (index: number) =>
        of.isMissing(field.key, index, column.key)

      const placeholders = typed.flatMap(({ row, index }) =>
        isMissing(index)
          ? []
          : cellPlaceholders(
              column,
              row[column.key],
              inOneLine(field.label, names[index], cellLabel(column, row))
            )
      )

      const open = typed.filter(({ row }) => applies(column, row))

      if (locked.includes(column.key)) {
        return placeholders
      }

      const name = columnName(of, field, column.label)

      const whole = !mayStayEmpty(column)
        ? []
        : emptyIn(
            name,
            open.filter(
              ({ row, index }) =>
                !isMissing(index) && isEmptyCell(column, row[column.key])
            ).length,
            open.length
          )

      // What an item of a list may leave out, such as its picture.
      const parts =
        column.type !== "list"
          ? []
          : column.fields
              .filter(({ required }) => !required)
              .flatMap(({ key, label }) =>
                emptyIn(
                  inOneLine(name, label),
                  open.filter(({ row }) =>
                    listItems
                      .parse(row[column.key])
                      .some(
                        (item) => isWrittenItem(item) && partIsBlank(item[key])
                      )
                  ).length,
                  open.length
                )
              )

      return [...placeholders, ...whole, ...parts]
    })
}

function itemGridEnds(field: ItemGridField, of: Of): LooseEnd[] {
  const value = itemGridOf(of.values[field.key])
  const { items, rows } = gridSourcesOf(field, of.values)
  const names = rowNamesOf(field, rows)

  const own = [...field.before, ...field.after].filter(
    ({ type }) => type !== "worked"
  )

  const numbers = field.cells.filter(({ type }) => type === "number")

  const placeholders = own
    .filter(({ type }) => type === "text" || type === "longText")
    .flatMap(({ key, label }) =>
      rows.flatMap(({ id }, index) =>
        of.isMissing(field.key, index, key)
          ? []
          : placeholderIn(
              inOneLine(field.label, names[index], label),
              value.own[id]?.[key]
            )
      )
    )

  if (isGridLocked(field, of.live) || rows.length === 0) {
    return placeholders
  }

  if (!isGridWritten(value)) {
    const isAsked = own.length > 0 || field.cells.some(isAnswered)

    return field.required || !isAsked || of.isMissing(field.key)
      ? placeholders
      : [...placeholders, empty(field.label)]
  }

  return [
    ...placeholders,
    ...own
      .filter(({ required }) => !required)
      .flatMap(({ key, label }) =>
        emptyIn(
          columnName(of, field, label),
          rows.filter(
            ({ id }, index) =>
              !of.isMissing(field.key, index, key) &&
              String(value.own[id]?.[key] ?? "").trim() === ""
          ).length,
          rows.length
        )
      ),
    // A number of a grid that is not required may be left out.
    ...(field.required ? [] : items).flatMap((item) =>
      numbers.flatMap(({ key, label }) =>
        emptyIn(
          columnName(of, field, `${item.id} ${label}`),
          rows.filter(
            ({ id }, index) =>
              !of.isMissing(field.key, index, gridCellKey(item.id, key)) &&
              gridNumber(value.cells[item.id]?.[id]?.[key]) === undefined
          ).length,
          rows.length
        )
      )
    ),
  ]
}

const isAnswered = ({ type }: ItemGridField["cells"][number]) =>
  type !== "worked"

function conceptGridEnds(
  field: Extract<Field, { type: "conceptGrid" }>,
  of: Of
): LooseEnd[] {
  const { rows, concepts, remarks = [] } = conceptGridOf(of.values[field.key])

  if (concepts.length === 0) {
    return field.required || of.isMissing(field.key) ? [] : [empty(field.label)]
  }

  const { label } = field.remarks

  return [
    ...rows.flatMap(({ name }, index) =>
      placeholderIn(
        inOneLine(field.label, name.trim() || `Row ${index + 1}`, label),
        remarks[index]
      )
    ),
    ...emptyIn(
      label,
      rows.filter((_, index) => isBlank(remarks[index])).length,
      rows.length
    ),
    ...concepts.flatMap(({ cells }, index) =>
      emptyIn(
        inOneLine(conceptNameAt(field.conceptName, index), "picture"),
        cells.filter(({ picture }) => picture === undefined).length,
        cells.length
      )
    ),
  ]
}

function scoreGridEnds(
  field: Extract<Field, { type: "scoreGrid" }>,
  of: Of
): LooseEnd[] {
  const { groups } = scoreGridOf(of.values[field.key])
  const { label } = field.summary.remarks

  if (groups.length === 0) {
    return field.required || of.isMissing(field.key) ? [] : [empty(field.label)]
  }

  return [
    ...groups.flatMap((group, index) =>
      placeholderIn(
        inOneLine(field.label, groupTitle(field, { groups }, index), label),
        group.remarks
      )
    ),
    ...emptyIn(
      label,
      groups.filter(({ remarks }) => isBlank(remarks)).length,
      groups.length
    ),
  ]
}

// Every type of field has its place here, and the type check fails for a new one.
function endsOf(field: Field, of: Of): LooseEnd[] {
  const value = of.values[field.key]
  const isSaid = of.isMissing(field.key)

  switch (field.type) {
    case "text":
    case "longText":
      return isSaid
        ? []
        : isBlank(value)
          ? field.required
            ? []
            : [empty(field.label)]
          : placeholderIn(field.label, value)
    case "number":
    case "date":
    case "currency":
    case "percentage":
    case "email":
    case "time":
    case "fileLink":
    case "select":
    case "drawing":
      return isSaid || field.required || !isBlank(value)
        ? []
        : [empty(field.label)]
    case "checklist":
      return isSaid || field.required || !isUnanswered(value)
        ? []
        : [empty(field.label)]
    case "table":
      return tableEnds(field, of)
    case "itemGrid":
      return itemGridEnds(field, of)
    case "conceptGrid":
      return conceptGridEnds(field, of)
    case "scoreGrid":
      return scoreGridEnds(field, of)
    // An unticked box is an answer.
    case "boolean":
    // Nobody types these.
    case "signature":
    case "instruction":
    case "staticList":
    case "pdfPreview":
    case "diagram":
      return []
    default:
      return field satisfies never
  }
}

// Whether a field applies with these answers. One that waits for another tool applies: the
// app shows it only then.
function isAsked({ onlyWhen }: Field, values: JsonObject): boolean {
  if (!onlyWhen || "locked" in onlyWhen) {
    return true
  }

  const held = values[onlyWhen.field]

  return "is" in onlyWhen ? held === onlyWhen.is : held !== onlyWhen.isNot
}

// `tool` is the definition as the project has it, with the items and rows its grids
// follow. `missing` are the answers that are wrong or missing, which are not said again.
// In the order of the kinds, and within one in the order of the fields.
export function looseEnds(
  tool: Pick<ToolDefinition, "fields" | "skippable" | "reviewFields">,
  {
    values,
    live = {},
    missing = [],
  }: {
    values: JsonObject
    live?: JsonObject
    missing?: readonly FieldError[]
  }
): LooseEnd[] {
  const said = new Set(
    missing.map(({ field, row, column }) => [field, row, column].join(" "))
  )

  const of: Of = {
    tool,
    values,
    live,
    isMissing: (field, row, column) => said.has([field, row, column].join(" ")),
  }

  const found = shownFields(tool, values)
    .filter(
      (field) =>
        isWritten(field) &&
        !field.hidden &&
        !tool.reviewFields?.includes(field.key) &&
        isAsked(field, values)
    )
    .flatMap((field) => endsOf(field, of))

  return looseEndKinds.flatMap((kind) =>
    found.filter((each) => each.kind === kind)
  )
}
