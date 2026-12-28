import type { JsonObject } from "@imhogen/engine/db/schema"
import { newRow } from "@imhogen/engine/fields/fixed-rows"
import { sourcedRows } from "@imhogen/engine/records/sourced-rows"
import type {
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"

const id = z.string().min(1)

const isKeyed = (keyedBy: string) => (row: JsonObject) =>
  id.safeParse(row[keyedBy]).success

type RowsFrom = NonNullable<TableField["rowsFrom"]>

type Fields = Pick<ToolDefinition, "fields"> & { workbook?: string }

export const followsAnother = ({ fields }: Fields) =>
  fields.some(
    (field) =>
      field.type === "table" && (field.rowsFrom?.tool || field.rowsFrom?.given)
  )

export const followsGiven = ({ fields }: Fields) =>
  fields.some((field) => field.type === "table" && field.rowsFrom?.given)

// The answers with one row for each row of the other screen a table follows
// (`rowsFrom` with `tool` and `keyedBy`), in its order: its ID, and what was typed for
// that ID. What was typed for a row that is gone is left out. The other cells of the
// row are worked out (lib/live-values.ts), from the same `records`: the screens named in
// `reads`, as they are now or as a version kept them. For a screen of a last phase
// reading an earlier phase's screen, rows come from `approved` (the version in force)
// and never from `records`, which may hold a draft.
//
// A table that follows a list no screen holds (`rowsFrom` with `given`) has the rows that
// list has for a draft. Work that was submitted or approved keeps its saved rows.
export function withFollowedRows(
  { fields, workbook }: Fields,
  values: JsonObject,
  records: GateWork["records"],
  approved?: GateWork["records"],
  given?: GateWork["given"]
): JsonObject {
  // The keys a table's rows have, in order, or nothing when it keeps its own.
  function keysFor(from: RowsFrom): JsonObject[] | undefined {
    const { keyedBy } = from

    if (from.given) {
      return given?.[from.field]?.follows?.map((key) => ({ [keyedBy]: key }))
    }

    if (!from.tool) {
      return undefined
    }

    const isEarlier =
      approved !== undefined &&
      workbook !== undefined &&
      !from.tool.startsWith(`${workbook}-`)

    const source = isEarlier ? approved[from.tool] : records[from.tool]

    return tableOf(source, from.field)
      .filter(isKeyed(keyedBy))
      .map((row): JsonObject => ({ [keyedBy]: row[keyedBy]! }))
  }

  const followed = fields.flatMap((field): [string, JsonObject[]][] => {
    const from = field.type === "table" ? field.rowsFrom : undefined
    const rows = from && keysFor(from)

    if (field.type !== "table" || !from || !rows) {
      return []
    }

    const { keyedBy } = from
    const typed = tableOf(values, field.key).filter(isKeyed(keyedBy))

    // As a row somebody adds does, each starts on its columns' starting options.
    const starts = newRow(field)

    return [
      [
        field.key,
        sourcedRows(rows, typed, keyedBy).map((row) => ({ ...starts, ...row })),
      ],
    ]
  })

  // A list no screen holds may have no rows at all. The screen then says nothing of the
  // table, as if it had none.
  const isLeftOut = ([key]: [string, unknown]) =>
    fields.some(
      (field) =>
        field.key === key && field.type === "table" && field.leftOutWhenEmpty
    ) && followed.some(([each, rows]) => each === key && rows.length === 0)

  return Object.fromEntries(
    Object.entries({ ...values, ...Object.fromEntries(followed) }).filter(
      (entry) => !isLeftOut(entry)
    )
  )
}
