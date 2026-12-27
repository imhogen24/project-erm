import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { downloadOf, type RecordRoute } from "@/lib/record-download"
// The tools, through which a record's screen is found.
import "@/lib/tools"
import { screenPdf } from "@/server/pdf/screen-pdf"

// Downloads a screen as a PDF.
export const GET = (request: NextRequest, route: RecordRoute) =>
  downloadOf(request, route, async (asked) =>
    pdfResponse(await screenPdf(asked), "attachment")
  )
