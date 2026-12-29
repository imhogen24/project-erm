import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
import { readEmailFile } from "@/server/project-emails/files"

// Opens one stored PDF of an email that was sent (or tried), inline by default or as a
// download with ?download=1. Every refusal is Page not found.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ emailId: string; place: string }> }
) {
  const { emailId, place } = await params
  const ctx = await myContext()
  const download = request.nextUrl.searchParams.get("download") === "1"

  return orPageNotFound(async () =>
    pdfResponse(
      await readEmailFile({ ctx, input: { emailId, place } }),
      download ? "attachment" : "inline"
    )
  )
}
