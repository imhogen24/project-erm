import { z } from "zod"

import type { JsonValue } from "../db/schema"

import {
  cellPreviewSource,
  type Field,
  type ToolDefinition,
} from "./define-tool"

// A field of another tool, by the tool's ID and the field's key.
export type UsedField = { tool: string; field: string }

// How a definition names one, wherever it does: an inherited field or column, a
// select's options, the rows of a table, a rule about another tool's answer.
const link = z.looseObject({
  tool: z.string(),
  field: z.string(),
  // The source must hold what this record does in the field of this key too.
  matchedOn: z.string().optional(),
})

// Fixed rows hold the sheet's own texts under the keys of the columns, so a column
// named "tool" there is no link.
const TEXTS = "fixedRows"

const inside = z.union([
  z.array(z.json()),
  z
    .record(z.string(), z.json())
    .transform((part) =>
      Object.entries(part).flatMap(([key, each]) =>
        key === TEXTS ? [] : [each]
      )
    ),
])

function linksIn(definition: JsonValue): UsedField[] {
  const named = link.safeParse(definition)
  const parts = inside.safeParse(definition)

  return [
    ...(named.success
      ? [named.data.field, named.data.matchedOn].flatMap((field) =>
          field === undefined ? [] : [{ tool: named.data.tool, field }]
        )
      : []),
    ...(parts.success ? parts.data.flatMap(linksIn) : []),
  ]
}

// The uploads that a table's rows show as a PDF, which are written as one text,
// such as "D2.12:executedPdf".
function uploadsIn(field: Field): UsedField[] {
  if (field.type !== "table") {
    return []
  }

  return field.columns
    .flatMap((column) => [
      ...("rowPreviews" in column ? (column.rowPreviews ?? []) : []),
      ...(column.type === "pdfPreview"
        ? (field.fixedRows ?? []).map((row) => row[column.key] ?? "")
        : []),
    ])
    .flatMap((text) => text.split(" + "))
    .flatMap((text) => {
      const source = cellPreviewSource(text)

      return "upload" in source ? [source.upload] : []
    })
}

// A table with a row for each record of another tool copies the fields its own
// system columns are named after.
const copiedIn = (field: Field): UsedField[] =>
  field.type === "table" && field.rowsFrom?.records && field.rowsFrom.tool
    ? field.columns.flatMap((column) =>
        column.systemFilled
          ? [{ tool: field.rowsFrom!.tool!, field: column.key }]
          : []
      )
    : []

// Every field of another tool that this one's definition names, each once. A tool
// it names with no field, such as one it only shows as a PDF or waits for, is not
// among them.
export function usedFields(tool: ToolDefinition): UsedField[] {
  const used = [
    // A definition is only data. This leaves out what is not set.
    ...linksIn(z.json().parse(JSON.parse(JSON.stringify(tool)))),
    ...tool.fields.flatMap(uploadsIn),
    ...tool.fields.flatMap(copiedIn),
  ].filter((each) => each.tool !== tool.id)

  return [
    ...new Map(
      used.map((each) => [`${each.tool} ${each.field}`, each])
    ).values(),
  ]
}
