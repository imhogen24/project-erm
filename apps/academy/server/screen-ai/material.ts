import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import {
  itemLabel,
  letterOf,
  listItems,
  partIsBlank,
  textPartOf,
  type ListColumn,
} from "@imhogen/engine/fields/list-cell"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type {
  Column,
  Field,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import { tableOf } from "@/lib/gate"
import { screenTextIn } from "@/lib/screen-ai/suggestions"

import type { ScreenRules, SendSpec, SentMaterial, SentTableRow } from "./rules"

// Extracts every number token from a text (e.g. "45–60" -> ["45", "60"],
// "10,000" -> ["10000"], "15.0" -> ["15.0", "15"]).
export function numbersInText(value: string): string[] {
  const matches = value.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []
  const found: string[] = []

  for (const raw of matches) {
    const clean = raw.replace(/,/g, "")

    found.push(clean)

    const numeric = Number(clean)

    if (!Number.isNaN(numeric)) {
      found.push(String(numeric))
    }
  }

  return found
}

function tableFieldOf(
  tool: ToolDefinition,
  key: string
): TableField | undefined {
  const field = tool.fields.find((each) => each.key === key)

  return field?.type === "table" ? field : undefined
}

function columnOf(table: TableField, key: string): Column | undefined {
  return table.columns.find((each) => each.key === key)
}

// An ID, or picks of IDs. The app gave them, so nothing rests on one.
const holdsIds = (column: Column) =>
  column.numbered !== undefined ||
  ("optionsFrom" in column && column.optionsFrom !== undefined)

type ListLines = { formatted: string[]; texts: string[] }

function listLines(column: ListColumn, raw: JsonValue | undefined): ListLines {
  const items = listItems.parse(raw)
  const formatted: string[] = []
  const texts: string[] = []
  const labels = column.labels ?? "letters"

  for (const [index, item] of items.entries()) {
    const parts: string[] = []

    for (const part of column.fields) {
      if (part.type === "drawing") {
        continue
      }

      const value = textPartOf(item, part.key).trim()

      if (!partIsBlank(value)) {
        parts.push(value)
        texts.push(value)
      }
    }

    if (parts.length > 0) {
      const mark =
        labels === "numbers"
          ? itemLabel(undefined, index, "numbers")
          : letterOf(index)

      // The letter is shown to the AI for orientation, but never added to `written`,
      // so the AI cannot quote "A:" or "B:" as student text.
      formatted.push(`${mark}: ${parts.join(" / ")}`)
    }
  }

  return { formatted, texts }
}

type SerializedSpecs = {
  lines: string[]
  tables: Record<string, SentTableRow[]>
  hasContent: boolean
}

function serializeSpecs(
  tool: ToolDefinition,
  values: JsonObject | undefined,
  specs: readonly SendSpec[],
  written: string[],
  ids: Set<string>
): SerializedSpecs {
  const lines: string[] = []
  const tables: Record<string, SentTableRow[]> = {}
  let hasContent = false

  if (!values) {
    return { lines, tables, hasContent }
  }

  for (const spec of specs) {
    if ("field" in spec) {
      const field: Field | undefined = tool.fields.find(
        (each) => each.key === spec.field
      )

      if (!field) {
        continue
      }

      const value = screenTextIn(values, spec.field)

      if (value !== "") {
        hasContent = true
        written.push(value)
        lines.push(`${field.label} (${field.key}): ${value}`)
      }

      continue
    }

    const table = tableFieldOf(tool, spec.table)

    if (!table) {
      continue
    }

    const rows = tableOf(values, spec.table)
    const sentRows: SentTableRow[] = []
    const rowLines: string[] = []

    for (const row of rows) {
      const id = screenTextIn(row, "id")
      const cells: Record<string, string> = {}
      const lists: Record<string, string[]> = {}
      const parts: string[] = []
      let rowHasContent = false

      for (const columnKey of spec.columns) {
        const column = columnOf(table, columnKey)

        if (!column) {
          continue
        }

        if (column.type === "list") {
          const { formatted, texts } = listLines(column, row[columnKey])

          lists[columnKey] = texts

          if (texts.length > 0) {
            rowHasContent = true
            written.push(...texts)
            parts.push(
              `${column.label} [${columnKey}]: ${formatted.join(" | ")}`
            )
          }
        } else {
          const value = screenTextIn(row, columnKey)

          cells[columnKey] = value

          if (value !== "") {
            if (columnKey !== "id") {
              rowHasContent = true
            }

            if (holdsIds(column)) {
              picksOf(value).forEach((each) => ids.add(each))
            } else {
              written.push(value)
            }

            parts.push(`${column.label} [${columnKey}]: ${value}`)
          }
        }
      }

      if (rowHasContent) {
        hasContent = true
        sentRows.push({ id, cells, listItems: lists })
        rowLines.push(`- ${parts.join("; ")}`)
      }
    }

    tables[spec.table] = sentRows

    if (rowLines.length > 0) {
      lines.push(`Table ${table.label} (${table.key}):`, ...rowLines)
    }
  }

  return { lines, tables, hasContent }
}

// Builds the text and structured material sent to the AI for a screen. Only fields
// explicitly listed in `rules.send` and `rules.alsoRead` are included: weights,
// drawings, comments, person names, project names and workspace names are never sent.
export function screenMaterialOf({
  tool,
  values,
  otherScreens,
  rules,
}: {
  tool: ToolDefinition
  values: JsonObject
  otherScreens: Readonly<
    Record<string, { tool: ToolDefinition; values: JsonObject } | undefined>
  >
  rules: ScreenRules
}): SentMaterial | undefined {
  const written: string[] = []
  const ids = new Set<string>()
  const main = serializeSpecs(tool, values, rules.send, written, ids)

  if (!main.hasContent) {
    return undefined
  }

  const sections: string[] = [
    `Screen: ${tool.name} (${tool.id})`,
    ...main.lines,
  ]

  const otherTables: Record<string, Record<string, SentTableRow[]>> = {}

  for (const extra of rules.alsoRead) {
    const other = otherScreens[extra.toolId]

    if (!other) {
      continue
    }

    const serialized = serializeSpecs(
      other.tool,
      other.values,
      extra.send,
      written,
      ids
    )

    otherTables[extra.toolId] = serialized.tables

    if (serialized.lines.length > 0) {
      sections.push(
        "",
        `Context screen: ${other.tool.name} (${other.tool.id})`,
        ...serialized.lines
      )
    }
  }

  const numbers = new Set<string>()

  for (const piece of written) {
    for (const num of numbersInText(piece)) {
      numbers.add(num)
    }
  }

  return {
    text: sections.join("\n"),
    written,
    ids,
    numbers,
    tables: main.tables,
    otherTables,
  }
}
