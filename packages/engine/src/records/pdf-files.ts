import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "../db"
import { files, type JsonObject, type JsonValue } from "../db/schema"
import { fileIdOf } from "../fields/file-reference"
import { tools } from "../tools/registry"
import { ValidationError, type FieldError } from "./validate"

const PDF = "application/pdf"

// The same words as the upload button says it in.
const NOT_A_PDF = "Upload a PDF file."

const text = z.string().catch("")

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

type Upload = Omit<FieldError, "message"> & { id: string }

// The uploads held where only a PDF may be, and where each is. A website link is no upload.
function pdfOnlyUploads(toolId: string, payload: JsonObject): Upload[] {
  const uploadIn = (value: JsonValue | undefined) => fileIdOf(text.parse(value))

  return (tools.getTool(toolId)?.fields ?? []).flatMap((field): Upload[] => {
    if (field.type === "fileLink") {
      const id = field.pdfOnly && uploadIn(payload[field.key])

      return id ? [{ field: field.key, id }] : []
    }

    if (field.type !== "table") {
      return []
    }

    const columns = field.columns.filter(
      (column) => column.type === "fileLink" && column.pdfOnly
    )

    return rows.parse(payload[field.key]).flatMap((row, index) =>
      columns.flatMap(({ key }) => {
        const id = uploadIn(row[key])

        return id ? [{ field: field.key, row: index, column: key, id }] : []
      })
    )
  })
}

// Refuses a save that puts an upload where only a PDF may be, when it is no PDF or not of
// this project. The upload button refuses it too, but a request can be made by hand. What
// the record held there already, `before`, stays, so an older draft can still be saved.
export async function assertPdfFiles(
  database: Pick<Database, "select">,
  { projectId, toolId }: { projectId: string; toolId: string },
  payload: JsonObject,
  before: JsonObject | undefined
): Promise<void> {
  const held = new Set(
    pdfOnlyUploads(toolId, before ?? {}).map((upload) => upload.id)
  )

  const uploads = pdfOnlyUploads(toolId, payload).filter(
    ({ id }) => !held.has(id)
  )

  if (uploads.length === 0) {
    return
  }

  const found = await database
    .select({ id: files.id })
    .from(files)
    .where(
      and(
        inArray(
          files.id,
          uploads.map(({ id }) => id)
        ),
        eq(files.projectId, projectId),
        eq(files.contentType, PDF)
      )
    )

  const pdfs = new Set(found.map(({ id }) => id))

  const errors = uploads.flatMap(({ id, ...at }) =>
    pdfs.has(id) ? [] : [{ ...at, message: NOT_A_PDF }]
  )

  if (errors.length > 0) {
    throw new ValidationError(errors)
  }
}
