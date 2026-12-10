import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@/server/audit/audit"
import {
  EVOKED_FUNCTIONS,
  evokedFunctionRows,
} from "@/server/design/evoked-functions"
import {
  EVOKED_MORPHOLOGICAL_MATRIX,
  evokedMatrixRows,
} from "@/server/design/evoked-morphological-matrix"
import {
  MORPHOLOGICAL_MATRIX,
  matrixRows,
} from "@/server/design/morphological-matrix"
import type { Field, ToolDefinition } from "@/server/tools/define-tool"
import { tools } from "@/server/tools/registry"

import type { FieldError } from "./validate"

type Reader = Pick<Transaction, "select">

type TableField = Extract<Field, { type: "table" }>

const rows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

const text = z.string().trim().catch("")

// The rows each table of the tool that keeps the rows it starts on
// (`keptRows`) starts on, built from the project's other tools, by table:
// P3b.2's evoked functions from P3b.1, P4.1a's matrix from P3b.1, and
// P4.1b's matrix from P3b.2.
export async function keptRowsOf(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<Map<string, JsonObject[]>> {
  switch (toolId) {
    case EVOKED_FUNCTIONS: {
      return new Map([
        ["evokedFunctions", await evokedFunctionRows(database, projectId)],
      ])
    }

    case MORPHOLOGICAL_MATRIX: {
      return new Map([["matrix", await matrixRows(database, projectId)]])
    }

    case EVOKED_MORPHOLOGICAL_MATRIX: {
      return new Map([["matrix", await evokedMatrixRows(database, projectId)]])
    }

    default: {
      return new Map()
    }
  }
}

function keptTables(toolId: string): TableField[] {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "table" && field.keptRows ? [field] : []
  )
}

// The tool as shown on the project: each table that keeps the rows it
// starts on knows how many there are, so the form keeps them and their
// locked cells.
export async function withKeptRowCounts(
  database: Reader,
  projectId: string,
  tool: ToolDefinition
): Promise<ToolDefinition> {
  if (keptTables(tool.id).length === 0) {
    return tool
  }

  const kept = await keptRowsOf(database, projectId, tool.id)

  return {
    ...tool,
    fields: tool.fields.map((field) =>
      field.type === "table" && field.keptRows
        ? {
            ...field,
            keptRows: {
              ...field.keptRows,
              count: kept.get(field.key)?.length ?? 0,
            },
          }
        : field
    ),
  }
}

// What stops a submit: a kept row that is gone, or one whose locked cell
// no longer holds what the app set, each named by its row, or, in a table
// of only its kept rows (`only`), a row added after them.
export async function unmetKeptRows(
  database: Reader,
  record: { projectId: string; toolId: string; payload: JsonObject }
): Promise<FieldError[]> {
  const tables = keptTables(record.toolId)

  if (tables.length === 0) {
    return []
  }

  const kept = await keptRowsOf(database, record.projectId, record.toolId)

  return tables.flatMap((table) => {
    const written = rows.parse(record.payload[table.key])
    const starts = kept.get(table.key) ?? []

    const added: FieldError[] =
      table.keptRows?.only && written.length > starts.length
        ? [
            {
              field: table.key,
              message: `Holds only the ${starts.length} rows it started on`,
            },
          ]
        : []

    return [
      ...added,
      ...starts.flatMap((start, index) => {
        const row = written[index]

        if (!row) {
          return [
            {
              field: table.key,
              message: `Row ${index + 1} was started from another tool and cannot be removed`,
            },
          ]
        }

        return (table.keptRows?.locked ?? []).flatMap((column) =>
          text.parse(row[column]) === text.parse(start[column])
            ? []
            : [
                {
                  field: table.key,
                  row: index,
                  column,
                  message: `Must stay ${text.parse(start[column])}`,
                },
              ]
        )
      }),
    ]
  })
}
