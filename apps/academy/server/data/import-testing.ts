import type { JsonObject } from "@imhogen/engine/db/schema"
import { defineTool, type ToolInput } from "@imhogen/engine/tools/define-tool"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { ScreenData } from "@/lib/screen-data"

import { answersIn, fieldsOf } from "./screen-fields"

// What the tests of the import share.

// A screen with only these fields, which is never registered.
export const screenWith = (...fields: ToolInput["fields"]): ToolDefinition =>
  defineTool({
    id: "02A-P9.9",
    name: "Import Test",
    tier: "both",
    workbook: "02A",
    fields,
  })

type Answered = Pick<ScreenData, "fields" | "payload">

// What Export data gives of these answers.
export function exportOf(tool: ToolDefinition, values: JsonObject): Answered {
  const fields = fieldsOf(tool)

  return { fields, payload: answersIn(values, fields) }
}

// The hidden number that holds the highest ID given.
export const counter = (key: string) =>
  ({
    key,
    label: key,
    type: "number",
    systemFilled: true,
    hidden: true,
  }) as const

export const idColumn = (prefix: string, keptIn: string) =>
  ({
    key: "id",
    label: "ID",
    type: "text",
    numbered: { prefix, digits: 2, keptIn },
  }) as const
