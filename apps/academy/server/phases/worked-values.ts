import type { JsonObject } from "@imhogen/engine/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import { withOwnRows } from "@imhogen/engine/fields/own-rows"
import { shownFromValues } from "@imhogen/engine/fields/shown-from"
import { withLive } from "@imhogen/engine/fields/with-live"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { liveValues, type Around } from "@/lib/live-values"

const rows = z.array(z.record(z.string(), z.json())).catch([])

const isEmpty = (value: JsonObject[string] | undefined) =>
  value === undefined || value === null || value === ""

// The rows of each table that always has them, as the screen opens them: every fixed
// row, with the option a cell nobody answered starts on.
function withFixedRows(tool: ToolDefinition, values: JsonObject): JsonObject {
  const tables = tool.fields.flatMap((field): [string, JsonObject[]][] => {
    if (field.type !== "table" || !field.fixedRows) {
      return []
    }

    const saved = rows.parse(values[field.key])
    const starts = startingFixedRows(field)

    const opened = starts.map((start, index): JsonObject => ({
      ...start,
      ...Object.fromEntries(
        Object.entries(saved[index] ?? {}).filter(
          ([, value]) => !isEmpty(value)
        )
      ),
      ...field.fixedRows![index],
    }))

    return [[field.key, [...opened, ...saved.slice(starts.length)]]]
  })

  return { ...values, ...Object.fromEntries(tables) }
}

// A screen's answers with the starting rows, the worked-out cells and the totals, and
// `live`, only what the app works out of them.
export function workedValues(
  tool: ToolDefinition,
  values: JsonObject,
  around: Around
) {
  const opened = withFixedRows(tool, values)

  const parts = [
    liveValues(tool.id, opened, around),
    computedCells(tool.fields, opened),
    shownFromValues(tool, opened),
  ]

  // One after the other, as they may fill in cells of the same table, such as Verb +
  // Noun and Status of the evoked functions.
  const worked = parts.reduce<JsonObject>(withLive, opened)

  // Read from the merged rows, so a table that two of them fill in keeps both.
  const workedKeys = new Set(parts.flatMap((part) => Object.keys(part ?? {})))

  const live = Object.fromEntries(
    Object.entries(worked).filter(([key]) => workedKeys.has(key))
  )

  return { worked, live }
}

// The screen with the rows of its own tables among the options of those that list
// them, as the form adds them while they are typed.
export const withOwnOptions = ({
  tool,
  worked,
}: {
  tool: ToolDefinition
  worked: JsonObject
}): ToolDefinition => ({
  ...tool,
  fields: tool.fields.map((field) => withOwnRows(field, worked)),
})
