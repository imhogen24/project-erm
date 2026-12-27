import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
// The screens, whose records the minutes link to.
import "@/lib/tools"
import { minutesPdf } from "@/server/pdf/minutes-pdf"

// Downloads one set of meeting minutes as a PDF.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ minutesId: string }> }
) {
  const { minutesId } = await params
  const ctx = await myContext()

  return orPageNotFound(async () =>
    pdfResponse(await minutesPdf({ ctx, input: { minutesId } }), "attachment")
  )
}
