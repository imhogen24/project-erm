import { fileResponse } from "@imhogen/engine/files/file-response"
import type { NextRequest } from "next/server"

import { downloadOf, type RecordRoute } from "@/lib/record-download"
// The tools, through which a record's screen is found.
import "@/lib/tools"
import { screenXlsxFile } from "@/server/data/screen-xlsx"

// Downloads the answers of a screen as an Excel file, for whoever may download its data.
export const GET = (request: NextRequest, route: RecordRoute) =>
  downloadOf(request, route, async (asked) =>
    fileResponse(await screenXlsxFile(asked), {
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      disposition: "attachment",
      headers: { "X-Content-Type-Options": "nosniff" },
    })
  )
