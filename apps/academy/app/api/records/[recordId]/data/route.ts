import { fileResponse } from "@imhogen/engine/files/file-response"
import type { NextRequest } from "next/server"

import { downloadOf, type RecordRoute } from "@/lib/record-download"
// The tools, through which a record's screen is found.
import "@/lib/tools"
import { screenDataFile } from "@/server/data/screen-data"

// Downloads the answers of a screen as data. Never shown as a page: its text is what
// people typed.
export const GET = (request: NextRequest, route: RecordRoute) =>
  downloadOf(request, route, async (asked) =>
    fileResponse(await screenDataFile(asked), {
      contentType: "application/json",
      disposition: "attachment",
      headers: { "X-Content-Type-Options": "nosniff" },
    })
  )
