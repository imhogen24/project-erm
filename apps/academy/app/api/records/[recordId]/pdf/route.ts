import { isEngineError } from "@imhogen/engine/errors"
import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
// The tools, through which a record's screen is found.
import "@/lib/tools"
import { screenPdf } from "@/server/pdf/screen-pdf"

// The same answer to everything that is not there for this person, so it never tells
// anyone whether a record exists.
const pageNotFound = () =>
  new Response("Page not found", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  })

// Downloads a screen as a PDF, as it is now or, with `?version=1`, as it was in that
// earlier version of its phase.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ recordId: string }> }
) {
  const { recordId } = await params
  const ctx = await myContext()
  const versions = request.nextUrl.searchParams.getAll("version")

  try {
    const pdf = await screenPdf({
      ctx,
      input: {
        recordId,
        // Asked for twice, it is no version.
        ...(versions.length > 0 && { version: versions.join() }),
      },
    })

    return pdfResponse(pdf, "attachment")
  } catch (error) {
    if (
      isEngineError(error, "NOT_FOUND") ||
      isEngineError(error, "FORBIDDEN")
    ) {
      return pageNotFound()
    }

    throw error
  }
}
