import type { JsonObject } from "../db/schema"
import type { ToolDefinition } from "../tools/define-tool"

// The fields a skippable step hides for these answers (the tool's
// `skippable`): while its switch is on, the step's fields, such as P4.4a's
// canvas; while it is off, the reason.
export function skippedKeys(
  tool: Pick<ToolDefinition, "skippable">,
  values: JsonObject
): Set<string> {
  const skip = tool.skippable

  if (!skip) {
    return new Set()
  }

  return new Set(values[skip.switch] === true ? skip.fields : [skip.reason])
}

// The tool's fields as these answers show them: without the hidden ones,
// and with the reason asked for while the step is skipped.
export function shownFields<
  Tool extends Pick<ToolDefinition, "skippable" | "fields">,
>(tool: Tool, values: JsonObject): Tool["fields"] {
  const skip = tool.skippable

  if (!skip) {
    return tool.fields
  }

  const skipped = skippedKeys(tool, values)

  return tool.fields.flatMap((field) =>
    skipped.has(field.key)
      ? []
      : field.key === skip.reason
        ? [{ ...field, required: true }]
        : [field]
  )
}
