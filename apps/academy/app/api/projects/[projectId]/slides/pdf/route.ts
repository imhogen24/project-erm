import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"

import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
// The tools, whose approved answers the slides show.
import "@/lib/tools"
import { slidesPdf } from "@/server/pdf/slides-pdf"

// Forty slides with drawings take a while to make.
export const maxDuration = 300

// Downloads the slides for the defence of a project as one PDF.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await params
  const ctx = await myContext()

  return orPageNotFound(async () =>
    pdfResponse(await slidesPdf({ ctx, input: { projectId } }), "attachment")
  )
}
