import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import { previewCellKey } from "@imhogen/engine/fields/pdf-preview"
import type { Transaction } from "@imhogen/engine/audit"
import type { PreviewSource } from "@/server/tools/define-tool"
import { tools } from "@/server/tools/registry"

import { tableRows } from "./sourced-rows"

type Reader = Pick<Transaction, "select">

// A row read from one record of a tool of many records, with the cycle that
// addresses the record.
export type RecordRow = { cycle: number; row: JsonObject }

const shown = z.union([z.string(), z.number().transform(String)]).catch("")

const cell = z.union([z.string(), z.number(), z.boolean()]).catch("")

// The tables of the tool whose rows are another tool's records
// (`rowsFrom` with `records`), such as D7.4's vendors or D7.7's
// deliveries.
function recordTables(toolId: string) {
  return (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "table" && field.rowsFrom?.records && field.rowsFrom.tool
      ? [
          {
            table: field,
            source: field.rowsFrom.tool,
            by: field.rowsFrom.field,
          },
        ]
      : []
  )
}

// The rows of the tool's `table` read from another tool's records, read
// live: one per locked record of that tool raised for the row this record
// is, such as D7.4's vendors from the category's locked D7.3 RFQs, in the
// order they were raised. Each system cell holds the record's field of the
// same key, such as the RFQ Number and the Vendor.
export async function recordRows(
  database: Reader,
  projectId: string,
  toolId: string,
  tableKey: string,
  payload: JsonObject
): Promise<RecordRow[]> {
  const found = recordTables(toolId).find((each) => each.table.key === tableKey)

  // A tool of one record reads every locked record, such as D7.7's
  // deliveries; a tool of many, those raised for its own row.
  const many = tools.getTool(toolId)?.manyRecords !== undefined

  const raisedFor = found ? shown.parse(payload[found.by]) : ""

  if (!found || (many && raisedFor === "")) {
    return []
  }

  const records = await database
    .select({ cycle: toolRecords.cycle, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, found.source),
        eq(toolRecords.state, "locked")
      )
    )
    .orderBy(asc(toolRecords.cycle))

  const copied = found.table.columns.filter((column) => column.systemFilled)

  return records
    .filter(
      (record) => !many || shown.parse(record.payload[found.by]) === raisedFor
    )
    .map((record) => ({
      cycle: record.cycle,
      row: Object.fromEntries(
        copied.flatMap((column) =>
          record.payload[column.key] === undefined
            ? []
            : [[column.key, cell.parse(record.payload[column.key])]]
        )
      ),
    }))
}

// Each PDF preview field of a tool of many records that shows another tool
// of many records kept by the same field, such as D7.6's order: that
// tool's latest locked record raised for the same row, such as the
// category's D7.5 order, or the D8.5 inspection that last decided a D8.4
// batch. `values` are the record's values as shown.
async function sameRowPreviews(
  database: Reader,
  projectId: string,
  toolId: string,
  values: JsonObject
): Promise<[string, PreviewSource][]> {
  const tool = tools.getTool(toolId)
  const by = tool?.manyRecords?.field
  const raisedFor = by ? shown.parse(values[by]) : ""

  if (!tool || !by || raisedFor === "") {
    return []
  }

  const found = await Promise.all(
    tool.fields.map(async (field): Promise<[string, PreviewSource][]> => {
      if (
        field.type !== "pdfPreview" ||
        !("tool" in field.source) ||
        tools.getTool(field.source.tool)?.manyRecords?.field !== by
      ) {
        return []
      }

      const source = field.source.tool

      const records = await database
        .select({ cycle: toolRecords.cycle, payload: toolRecords.payload })
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            eq(toolRecords.toolId, source),
            eq(toolRecords.state, "locked")
          )
        )
        .orderBy(asc(toolRecords.cycle))

      const record = records.findLast(
        (each) => shown.parse(each.payload[by]) === raisedFor
      )

      return record ? [[field.key, { tool: source, cycle: record.cycle }]] : []
    })
  )

  return found.flat()
}

// The PDF preview of each row read from another tool's records, by its
// cell's key: that record's PDF, such as the D7.3 RFQ a D7.4 vendor came
// from. `values` are the record's values as shown; each row is matched to
// its record by its key, such as the RFQ Number, so a row kept as it was
// submitted opens the RFQ it names. With them, each preview field that
// shows the record of another such tool raised for the same row.
export async function recordRowPreviews(
  database: Reader,
  projectId: string,
  toolId: string,
  values: JsonObject
): Promise<[string, PreviewSource][]> {
  const found = await Promise.all(
    recordTables(toolId).map(async ({ table, source }) => {
      const previews = table.columns.filter(
        (column) => column.type === "pdfPreview"
      )

      const shownRows = tableRows.parse(values[table.key])

      if (previews.length === 0 || shownRows.length === 0) {
        return []
      }

      const keyedBy = table.rowsFrom?.keyedBy ?? ""

      const records = await database
        .select({ cycle: toolRecords.cycle, payload: toolRecords.payload })
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            eq(toolRecords.toolId, source),
            eq(toolRecords.state, "locked")
          )
        )
        .orderBy(asc(toolRecords.cycle))

      const cycles = new Map(
        records.map((record) => [
          shown.parse(record.payload[keyedBy]),
          record.cycle,
        ])
      )

      // A tool of one record shows every locked record in turn, so its
      // rows match them by place, as two deliveries may share a waybill.
      const many = tools.getTool(toolId)?.manyRecords !== undefined

      return shownRows.flatMap((row, index) => {
        const cycle = many
          ? cycles.get(shown.parse(row[keyedBy]))
          : records[index]?.cycle

        return cycle === undefined
          ? []
          : previews.map((column): [string, PreviewSource] => [
              previewCellKey(table.key, index, column.key),
              { tool: source, cycle },
            ])
      })
    })
  )

  return [
    ...found.flat(),
    ...(await sameRowPreviews(database, projectId, toolId, values)),
  ]
}
