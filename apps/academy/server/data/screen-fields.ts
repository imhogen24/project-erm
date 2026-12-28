import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { rowNumber } from "@imhogen/engine/fields/fixed-rows"
import { isKept } from "@imhogen/engine/fields/kept-ids"
import { ACROSS, workedKeyOf } from "@imhogen/engine/fields/item-grid"
import {
  bandOf,
  groupBelieves,
  groupTitle,
  groupTotal,
  scoreGridOf,
  shownScore,
} from "@imhogen/engine/fields/score-grid"
import { fixedValues } from "@imhogen/engine/fields/shown-from"
import { isSystemCell } from "@imhogen/engine/fields/used-cells"
import type {
  Column,
  Field,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import type { DataField } from "@/lib/screen-data"

// How the fields of a screen become the `fields`, `payload` and `worked_out` of its
// file, as pure functions.

type Row = Record<string, JsonValue>

const row = z.record(z.string(), z.json())

const rowsOf = (value: JsonValue | undefined): Row[] =>
  z.array(row.catch({})).catch([]).parse(value)

const isEmpty = (value: JsonValue | undefined) =>
  value === undefined || value === null || value === ""

const text = (key: string, label: string): DataField => ({
  key,
  label,
  type: "text",
})

const canvasAndPicture: DataField[] = [
  { key: "scene", label: "Canvas", type: "fileLink" },
  { key: "image", label: "Picture", type: "fileLink" },
]

// The types of the parts of an item grid that are held by ID and not in a list: by the
// ID of the row or of the item, or by that of the item and then of the row. Their `columns` name what
// is held under the last ID.
const BY_ROW = "byRow"

const BY_ITEM = "byItem"

const BY_ITEM_AND_ROW = "byItemAndRow"

// One field or column as the file names it, or none for what the file leaves out. A
// new type fails the type check here until it has its place.
function described(each: Field | Column): DataField[] {
  // What only the app uses, such as the highest row number given, and who logged a
  // row.
  if (each.hidden || ("loggedBy" in each && each.loggedBy)) {
    return []
  }

  const { key, label, type } = each

  switch (each.type) {
    // Who signed, and email addresses, are left out on purpose.
    case "signature":
    case "email":
    // Shown, and never an answer.
    case "instruction":
    case "staticList":
    case "pdfPreview": {
      return []
    }

    // Drawn from answers the file has already, but for a chart of a list the app
    // works out, which is under `worked_out`.
    case "diagram": {
      if (each.kind !== "chart" || each.worksFrom === undefined) {
        return []
      }

      const { name, series, limit } = each

      return [
        {
          key,
          label,
          type,
          columns: [
            text(name.column, name.label ?? name.column),
            ...series.map((one) => ({
              key: one.column,
              label: one.label ?? one.column,
              type: "number",
            })),
            ...(limit?.column === undefined
              ? []
              : [{ key: limit.column, label: limit.name, type: "number" }]),
          ],
        },
      ]
    }

    case "text":
    case "longText":
    case "number":
    case "date":
    case "boolean":
    case "currency":
    case "percentage":
    case "time":
    case "fileLink":
    case "select": {
      return [{ key, label, type }]
    }

    case "drawing": {
      return [{ key, label, type, columns: canvasAndPicture }]
    }

    case "checklist": {
      const columns = each.items.map((item) => ({
        key: item,
        label: item,
        type: "boolean",
      }))

      return [{ key, label, type, columns }]
    }

    case "table": {
      return [{ key, label, type, columns: each.columns.flatMap(described) }]
    }

    case "list": {
      const columns = each.fields.map((part) => ({
        key: part.key,
        label: part.label,
        type: part.type,
        ...(part.type === "drawing" && { columns: canvasAndPicture }),
      }))

      return [{ key, label, type, columns }]
    }

    case "conceptGrid": {
      const cells: DataField[] = [
        text("pick", "Pick"),
        {
          key: "picture",
          label: "Picture",
          type: "drawing",
          columns: canvasAndPicture,
        },
        {
          key: "copiedFrom",
          label: "Copied from",
          type: "drawing",
          columns: [text("pick", "Pick"), ...canvasAndPicture],
        },
      ]

      return [
        {
          key,
          label,
          type,
          columns: [
            {
              key: "rows",
              label: each.rowLabel,
              type: "table",
              columns: [text("name", each.nameLabel)],
            },
            {
              key: "concepts",
              label: each.conceptName,
              type: "table",
              columns: [
                {
                  key: "cells",
                  label: each.rowLabel,
                  type: "table",
                  columns: cells,
                },
              ],
            },
            { key: "remarks", label: each.remarks.label, type: "longText" },
          ],
        },
      ]
    }

    case "itemGrid": {
      const cells = each.cells.map((cell): DataField => {
        if (cell.type === "pick") {
          return {
            key: cell.key,
            label: cell.label,
            type: "pick",
            columns: [text("letter", "Letter"), text("text", "Option")],
          }
        }

        return cell.type === "number"
          ? { key: cell.key, label: cell.label, type: "number" }
          : text(cell.key, cell.label)
      })

      const ownColumns = [...each.before, ...each.after]

      // One the app works out is only in `worked_out`, as text, as such a cell is.
      const own = ownColumns.map((column) =>
        column.type === "worked"
          ? text(column.key, column.label)
          : { key: column.key, label: column.label, type: column.type }
      )

      // A last row, whose values are only in `worked_out`, as text.
      const footOf = (foot: (typeof each.foot)[number]): DataField => ({
        key: foot.key,
        label: foot.label,
        type: "row",
        columns: [
          ...(ownColumns.length > 0
            ? [
                {
                  key: "own",
                  label: each.rowName.one,
                  type: "row",
                  columns: ownColumns.map((column) =>
                    text(column.key, column.label)
                  ),
                },
              ]
            : []),
          {
            key: "items",
            label: each.itemName,
            type: BY_ITEM,
            columns: foot.across
              ? [text(ACROSS, foot.label)]
              : each.cells.map((cell) => text(cell.key, cell.label)),
          },
        ],
      })

      return [
        {
          key,
          label,
          type,
          columns: [
            // The IDs of the rows people added, in their order.
            ...("added" in each.rows
              ? [{ key: "rows", label: each.rowName.many, type: "list" }]
              : []),
            ...(own.length > 0
              ? [
                  {
                    key: "own",
                    label: each.rowName.one,
                    type: BY_ROW,
                    columns: own,
                  },
                ]
              : []),
            {
              key: "cells",
              label: each.itemName,
              type: BY_ITEM_AND_ROW,
              columns: cells,
            },
            ...(each.foot.length > 0
              ? [
                  {
                    key: "foot",
                    label: "Under the rows",
                    type: "rows",
                    columns: each.foot.map(footOf),
                  },
                ]
              : []),
          ],
        },
      ]
    }

    case "scoreGrid": {
      const { summary } = each

      const scores: DataField[] = [
        ...each.scores.map((score) => ({
          key: score.key,
          label: score.label,
          type: "number",
        })),
        text("believe", each.believe.label),
      ]

      const groups: DataField[] = [
        { key: "source", label: each.groupsName, type: "boolean" },
        { key: "scores", label: each.rowLabel, type: "table", columns: scores },
        { key: "decision", label: summary.decision.label, type: "select" },
        { key: "remarks", label: summary.remarks.label, type: "longText" },
        text("title", summary.idLabel),
        text("total", summary.scoreLabel),
        text("meaning", summary.bands.label),
      ]

      return [
        {
          key,
          label,
          type,
          columns: [
            {
              key: "groups",
              label: each.groupsName,
              type: "table",
              columns: groups,
            },
          ],
        },
      ]
    }
  }
}

export const fieldsOf = (tool: Pick<ToolDefinition, "fields">): DataField[] =>
  tool.fields.flatMap(described)

// An answer as it is stored, with only what `fields` names, or undefined when nobody
// gave one. A row stays though it is empty, so every row keeps its place.
function answerIn(
  value: JsonValue | undefined,
  { type, columns }: Pick<DataField, "type" | "columns">
): JsonValue | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined
  }

  if (!columns) {
    return Array.isArray(value) && value.length === 0 ? undefined : value
  }

  if (type === BY_ROW || type === BY_ITEM || type === BY_ITEM_AND_ROW) {
    const inner = { type: type === BY_ITEM_AND_ROW ? BY_ROW : "row", columns }

    const held = Object.entries(row.catch({}).parse(value)).flatMap(
      ([id, each]) => {
        const answer = answerIn(each, inner)

        return answer === undefined ? [] : [[id, answer] as const]
      }
    )

    return held.length > 0 ? Object.fromEntries(held) : undefined
  }

  if (Array.isArray(value)) {
    const rows = rowsOf(value).map((each) => answersIn(each, columns))

    return rows.some((each) => Object.keys(each).length > 0) ? rows : undefined
  }

  const parts = answersIn(row.catch({}).parse(value), columns)

  return Object.keys(parts).length > 0 ? parts : undefined
}

export function answersIn(
  values: JsonObject,
  fields: readonly DataField[]
): JsonObject {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const { key } = field
      const answer = answerIn(values[key], field)

      return answer === undefined ? [] : [[key, answer]]
    })
  )
}

const filled = (cells: Record<string, JsonValue | undefined>): JsonObject =>
  Object.fromEntries(
    Object.entries(cells).flatMap(([key, value]) =>
      value === undefined || isEmpty(value) ? [] : [[key, value]]
    )
  )

// What the app worked out in one field, beside its answer in `payload`.
function workedIn(
  field: Field,
  answer: JsonValue | undefined,
  live: JsonValue | undefined
): JsonValue | undefined {
  if (field.type === "table") {
    const columns = field.columns.filter(
      (column) =>
        described(column).length > 0 &&
        !column.inherited &&
        (column.systemFilled ||
          column.systemWhen !== undefined ||
          (column.numbered && !isKept(column)))
    )

    const lively = rowsOf(live)
    // One the app works out whole has no rows in `payload`.
    const rows = field.workedOut ? lively.map((): Row => ({})) : rowsOf(answer)

    // Only the app fills it in, so `payload` has none of its rows.
    if (field.readOnly && rows.length === 0) {
      const whole = lively.map((each) =>
        filled(
          Object.fromEntries(
            field.columns
              .filter((column) => described(column).length > 0)
              .map(({ key }) => [key, each[key]])
          )
        )
      )

      return whole.length > 0 ? whole : undefined
    }

    if (columns.length === 0 || rows.length === 0) {
      return undefined
    }

    return rows.map((saved, index) => {
      const merged = { ...field.fixedRows?.[index], ...saved }

      return filled(
        Object.fromEntries(
          columns
            // One the app keeps in the record is there already.
            .filter(
              (column) =>
                !(column.key in saved) &&
                (column.systemWhen === undefined ||
                  isSystemCell(column, merged))
            )
            .map((column) => [
              column.key,
              rowNumber(column, index) ?? lively[index]?.[column.key],
            ])
        )
      )
    })
  }

  if (field.type === "scoreGrid") {
    const value = scoreGridOf(answer)

    if (value.groups.length === 0) {
      return undefined
    }

    return {
      groups: value.groups.map((group, index) => {
        const total = groupTotal(field, group)

        return filled({
          scores: groupBelieves(field, group).map((believe) =>
            filled({ believe: shownScore(believe) })
          ),
          title: groupTitle(field, value, index),
          total: shownScore(total),
          meaning: bandOf(field, total),
        })
      }),
    }
  }

  if (field.type === "diagram") {
    const [chart] = described(field)

    return chart && answerIn(live, chart)
  }

  return isEmpty(live) ? undefined : live
}

// The values the screen works out, in the words it shows them in. A table has one
// entry for each of its rows in `payload`, in the same order. One the app works out
// whole has all its rows here, and none there.
export function workedOutOf(
  tool: ToolDefinition,
  payload: JsonObject,
  live: JsonObject
): JsonObject {
  const all: JsonObject = { ...fixedValues(tool), ...live }

  return Object.fromEntries(
    tool.fields.flatMap((field) => {
      const worked =
        described(field).length > 0
          ? workedIn(
              field,
              payload[field.key],
              all[field.type === "itemGrid" ? workedKeyOf(field) : field.key]
            )
          : undefined

      return worked === undefined ? [] : [[field.key, worked]]
    })
  )
}
