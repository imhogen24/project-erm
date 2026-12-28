import { z } from "zod"

import { getApp } from "../app/app-definition"
import type { Transaction } from "../db"
import type { JsonObject } from "../db/schema"
import { namedRows, rowKeyColumn } from "../fields/comment-rows"
import { gridSourcesOf } from "../fields/item-grid"
import { keptColumnsOf } from "../fields/kept-ids"
import { withGridSources } from "../records/item-grids"
import { pickedFrom } from "../records/project-reads"
import type { Field, TableField } from "../tools/define-tool"
import { getTool } from "../tools/registry"

type Reader = Pick<Transaction, "select">

// One row a comment can be put on: its table on the screen, what it is known by
// and what it is called now.
export type CommentRow = {
  field: string
  // The table's title.
  table: string
  key: string
  name: string
}

const tableRows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

// Rows read from another table are known by its IDs, so that table must keep them.
function keepsSourceIds(toolId: string, { rowsFrom }: TableField): boolean {
  const source = getTool(rowsFrom?.tool ?? toolId)?.fields.find(
    ({ key }) => key === rowsFrom?.field
  )

  return (
    !rowsFrom?.records &&
    !rowsFrom?.given &&
    source !== undefined &&
    keptColumnsOf([source]).some(({ column }) => column === rowsFrom?.keyedBy)
  )
}

function takesComments(toolId: string, field: Field): boolean {
  if (field.hidden) {
    return false
  }

  if (field.type === "scoreGrid" || field.type === "itemGrid") {
    return true
  }

  return (
    field.type === "table" &&
    rowKeyColumn(field) !== undefined &&
    (!field.rowsFrom || keepsSourceIds(toolId, field))
  )
}

const fieldsOf = (toolId: string): Field[] =>
  getApp().rowComments
    ? (getTool(toolId)?.fields.filter((field) =>
        takesComments(toolId, field)
      ) ?? [])
    : []

// The tables of a screen whose rows take comments. None in an app without them.
export const commentTablesOf = (toolId: string): string[] =>
  fieldsOf(toolId).map(({ key }) => key)

// Every row of a screen that takes comments, as it is now. Where a table's rows
// come from says where to look: the definition for fixed ones, the saved record for
// those people add, and the other screen's record, as pick lists read it, for those
// of another screen. Never a table's or grid's answers, which hold only what
// somebody answered. The check of a new comment, the names, and which rows are
// gone all come from here. A new kind of table is added in fields/comment-rows.ts,
// and here when its rows are kept in a new place.
export async function commentRowsOf(
  database: Reader,
  {
    projectId,
    toolId,
    payload,
  }: { projectId: string; toolId: string; payload: JsonObject }
): Promise<CommentRow[]> {
  const found: CommentRow[] = []

  const fields = await withGridSources(database, projectId, fieldsOf(toolId))

  for (const field of fields) {
    if (field.type === "itemGrid") {
      const { rows } = gridSourcesOf(field, payload)

      found.push(
        ...namedRows(field, rows).flatMap((row) =>
          row ? [{ field: field.key, table: field.label, ...row }] : []
        )
      )

      continue
    }

    const from = field.type === "table" ? field.rowsFrom : undefined

    const held = from?.tool
      ? await pickedFrom(database, projectId, from.tool)
      : payload

    const rows =
      field.type === "table" && !from && keptColumnsOf([field]).length === 0
        ? (field.fixedRows ?? [])
        : tableRows.parse(held[from?.field ?? field.key])

    found.push(
      ...namedRows(field, rows).flatMap((row) =>
        row ? [{ field: field.key, table: field.label, ...row }] : []
      )
    )
  }

  return found
}
