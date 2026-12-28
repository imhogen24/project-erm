import type { JsonObject } from "@imhogen/engine/db/schema"
import { sourcedRows } from "@imhogen/engine/records/sourced-rows"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"

const id = z.string().min(1)

type Fields = Pick<ToolDefinition, "fields"> & { workbook?: string }

export const followsAnother = ({ fields }: Fields) =>
  fields.some((field) => field.type === "table" && field.rowsFrom?.tool)

// The answers with one row for each row of the other screen a table follows
// (`rowsFrom` with `tool` and `keyedBy`), in its order: its ID, and what was typed for
// that ID. What was typed for a row that is gone is left out. The other cells of the
// row are worked out (lib/live-values.ts), from the same `records`: the screens named in
// `reads`, as they are now or as a version kept them. For a screen of a last phase
// reading an earlier phase's screen, rows come from `approved` (the version in force)
// and never from `records`, which may hold a draft.
export function withFollowedRows(
  { fields, workbook }: Fields,
  values: JsonObject,
  records: GateWork["records"],
  approved?: GateWork["records"]
): JsonObject {
  const followed = fields.flatMap((field): [string, JsonObject[]][] => {
    const from = field.type === "table" ? field.rowsFrom : undefined

    if (!from?.tool) {
      return []
    }

    const { keyedBy } = from
    const isKeyed = (row: JsonObject) => id.safeParse(row[keyedBy]).success

    const isEarlier =
      approved !== undefined &&
      workbook !== undefined &&
      !from.tool.startsWith(`${workbook}-`)

    const source = isEarlier ? approved[from.tool] : records[from.tool]

    const rows = tableOf(source, from.field)
      .filter(isKeyed)
      .map((row): JsonObject => ({ [keyedBy]: row[keyedBy]! }))

    const typed = tableOf(values, field.key).filter(isKeyed)

    return [[field.key, sourcedRows(rows, typed, keyedBy)]]
  })

  return { ...values, ...Object.fromEntries(followed) }
}
