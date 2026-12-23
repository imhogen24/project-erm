import { z } from "zod"

import { getApp } from "../app/app-definition"

import type { Database } from "../db"
import type { JsonObject, JsonValue } from "../db/schema"
import { rolesOn } from "../permissions/permissions"
import type { ToolDefinition } from "../tools/define-tool"
import { tools } from "../tools/registry"

type Reader = Pick<Database, "select">

// Whether this person reads the project as its client: every role they hold
// on it is the app's client role (`clientRole`, the ERM's Client). Someone
// who also holds a staff role reads it as staff.
export async function readsAsClient(
  database: Reader,
  actor: string,
  projectId: string
): Promise<boolean> {
  const held = await rolesOn(database, actor, projectId)

  return held.length > 0 && held.every((role) => role === getApp().clientRole)
}

type Field = ToolDefinition["fields"][number]

type TableField = Extract<Field, { type: "table" }>

const cellText = z.string().catch("")

// Whether a row is one of IMHOGEN's own (`internalRows`), by its cell.
function isInternalRow(rule: TableField["internalRows"], cell: string) {
  return Boolean(rule?.is.includes(cell))
}

// The places of a table's fixed rows the client never gets.
function internalFixedRows(field: TableField): Set<number> {
  return new Set(
    (field.fixedRows ?? []).flatMap((row, index) =>
      isInternalRow(
        field.internalRows,
        row[field.internalRows?.column ?? ""] ?? ""
      )
        ? [index]
        : []
    )
  )
}

// A table without the columns the client never gets, nor their values in its
// fixed rows, nor the fixed rows the client never gets. Any other field, or
// a table with none, is the same field.
function withoutInternalColumns(field: Field): Field {
  if (field.type !== "table") {
    return field
  }

  const hidden = new Set(
    field.columns
      .filter((column) => column.internalOnly)
      .map((column) => column.key)
  )

  const hiddenRows = internalFixedRows(field)

  if (hidden.size === 0 && hiddenRows.size === 0) {
    return field
  }

  // What is set by a fixed row's place, kept for the rows still shown, so a
  // hint, note, preview or option never moves onto the next row.
  const kept = <T>(list: readonly T[] | undefined) => {
    const shown = list?.filter((_, index) => !hiddenRows.has(index))

    return shown && shown.length > 0 ? shown : undefined
  }

  return {
    ...field,
    columns: field.columns
      .filter((column) => !hidden.has(column.key))
      .map((column) =>
        hiddenRows.size === 0
          ? column
          : {
              ...column,
              ...("placeholders" in column && {
                placeholders: kept(column.placeholders),
              }),
              ...("rowPreviews" in column && {
                rowPreviews: kept(column.rowPreviews),
              }),
              ...("rowOptions" in column && {
                rowOptions: kept(column.rowOptions),
              }),
            }
      ),
    ...(field.fixedRowNotes && { fixedRowNotes: kept(field.fixedRowNotes) }),
    ...(field.fixedRows && {
      fixedRows: field.fixedRows
        .filter((_, index) => !hiddenRows.has(index))
        .map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(([key]) => !hidden.has(key))
          )
        ),
    }),
  }
}

// The tool as one reader's form and PDF show it: never the fields the system
// keeps for its own steps, and for the client, none of IMHOGEN's own fields
// or table columns (`internalOnly`), nor the fixed rows it never gets
// (`internalRows`).
export function toolAsShown(
  tool: ToolDefinition,
  reader: { client: boolean }
): ToolDefinition {
  const fields = tool.fields
    .filter((field) => !field.hidden && !(reader.client && field.internalOnly))
    .map((field) => (reader.client ? withoutInternalColumns(field) : field))

  const same =
    fields.length === tool.fields.length &&
    fields.every((field, index) => field === tool.fields[index])

  return same ? tool : { ...tool, fields }
}

// The tool's fields the client never gets, for each table, the columns the
// client never gets, and each table with rows the client never gets.
function internalParts(toolId: string) {
  const fields = new Set<string>()
  const columns = new Map<string, Set<string>>()
  const rowTables = new Map<string, TableField>()

  for (const field of tools.getTool(toolId)?.fields ?? []) {
    if (field.internalOnly) {
      fields.add(field.key)
    } else if (field.type === "table") {
      const hidden = field.columns.filter((column) => column.internalOnly)

      if (hidden.length > 0) {
        columns.set(field.key, new Set(hidden.map((column) => column.key)))
      }

      if (field.internalRows) {
        rowTables.set(field.key, field)
      }
    }
  }

  return { fields, columns, rowTables }
}

// Whether the tool has any field, table column or table row the client never
// gets.
export function hasInternalFields(toolId: string): boolean {
  const { fields, columns, rowTables } = internalParts(toolId)

  return fields.size > 0 || columns.size > 0 || rowTables.size > 0
}

const row = z.record(z.string(), z.unknown())

// One table row without the columns the client never gets.
function withoutColumns(value: JsonValue, hidden: Set<string>): JsonValue {
  if (!row.safeParse(value).success) {
    return value
  }

  // SAFETY: a row that parsed as a record is a JsonObject.
  const cells = value as JsonObject

  return Object.fromEntries(
    Object.entries(cells).filter(([column]) => !hidden.has(column))
  )
}

// A table's rows without those the client never gets, by the cell that
// names them. A fixed row's saved row always holds its fixed cell (the
// server refuses one that does not), so filtering by the cell alone covers
// it, and filtering twice changes nothing.
function withoutRows(rows: JsonValue[], field: TableField): JsonValue[] {
  const column = field.internalRows!.column

  return rows.filter((cells) => {
    const parsed = row.safeParse(cells)

    return !(
      parsed.success &&
      isInternalRow(field.internalRows, cellText.parse(parsed.data[column]))
    )
  })
}

// The payload without the values of the tool's fields, table columns and
// table rows the client never gets.
export function withoutInternalValues(
  toolId: string,
  payload: JsonObject
): JsonObject {
  const { fields, columns, rowTables } = internalParts(toolId)

  if (fields.size === 0 && columns.size === 0 && rowTables.size === 0) {
    return payload
  }

  const shown: JsonObject = {}

  for (const [key, value] of Object.entries(payload)) {
    if (fields.has(key)) {
      continue
    }

    const hidden = columns.get(key)
    const rowTable = rowTables.get(key)

    const rows =
      rowTable && Array.isArray(value) ? withoutRows(value, rowTable) : value

    shown[key] =
      hidden && Array.isArray(rows)
        ? rows.map((cells) => withoutColumns(cells, hidden))
        : rows
  }

  return shown
}
