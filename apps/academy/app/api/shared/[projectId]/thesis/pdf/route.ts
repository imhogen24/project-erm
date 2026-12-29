import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { orTryAgain } from "@/lib/busy-download"
import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
// The tools, whose approved answers the chapters print.
import "@/lib/tools"
import { clientThesisPdf } from "@/server/clients/client-pdf"

// A long thesis with its attached files takes a while to make.
export const maxDuration = 300

// Downloads the whole thesis as a PDF for an active client, only after the
// project's final approval.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await params
  const ctx = await myContext()

  return orPageNotFound(() =>
    orTryAgain(async () =>
      pdfResponse(
        await clientThesisPdf({ ctx, input: { projectId } }),
        "attachment"
      )
    )
  )
}
