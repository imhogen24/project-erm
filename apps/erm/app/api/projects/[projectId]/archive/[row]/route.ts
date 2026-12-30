import { notFound } from "next/navigation"
import { z } from "zod"

import { requireSession } from "@/lib/session"
import { ensureToolsRegistered } from "@/lib/tools"
import { getDatabase } from "@/server/database"
import { archivedPdf } from "@/server/pdf/archive"
import { FileNotFoundError } from "@imhogen/engine/files/storage"
import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { RecordNotFoundError } from "@imhogen/engine/records/record-errors"

// One document of the project's archive, saved as a file under its standard
// name. Every refusal is the same not-found answer.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; row: string }> }
) {
  const { projectId, row } = await params

  ensureToolsRegistered()

  const session = await requireSession()
  const index = z.coerce.number().int().min(0).safeParse(row)

  if (!z.uuid().safeParse(projectId).success || !index.success) {
    notFound()
  }

  let pdf

  try {
    pdf = await archivedPdf(
      getDatabase(),
      session.user.id,
      projectId,
      index.data
    )
  } catch (error) {
    if (
      error instanceof PermissionDeniedError ||
      error instanceof RecordNotFoundError ||
      error instanceof FileNotFoundError
    ) {
      notFound()
    }

    throw error
  }

  return pdfResponse(pdf, "attachment")
}
