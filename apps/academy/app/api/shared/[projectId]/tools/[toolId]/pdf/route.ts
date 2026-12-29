import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { orTryAgain } from "@/lib/busy-download"
import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
// The tools, before one is printed.
import "@/lib/tools"
import { clientScreenPdf } from "@/server/clients/client-pdf"

// Downloads one approved screen as a PDF for an active client.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ projectId: string; toolId: string }> }
) {
  const { projectId, toolId } = await params
  const ctx = await myContext()

  return orPageNotFound(() =>
    orTryAgain(async () =>
      pdfResponse(
        await clientScreenPdf({ ctx, input: { projectId, toolId } }),
        "attachment"
      )
    )
  )
}
