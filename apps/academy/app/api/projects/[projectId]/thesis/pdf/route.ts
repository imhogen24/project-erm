import { pdfResponse } from "@imhogen/engine/pdf/pdf-response"
import type { NextRequest } from "next/server"

import { orTryAgain } from "@/lib/busy-download"
import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
// The tools, whose approved answers the chapters print.
import "@/lib/tools"
import { thesisPdf } from "@/server/pdf/thesis-pdf"

// A long thesis with its attached files takes a while to make.
export const maxDuration = 300

// Downloads the thesis of a project as one PDF, or with `?chapter=CH-04` that chapter.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await params
  const ctx = await myContext()
  const chapters = request.nextUrl.searchParams.getAll("chapter")

  return orPageNotFound(() =>
    orTryAgain(async () =>
      pdfResponse(
        await thesisPdf({
          ctx,
          input: {
            projectId,
            // Asked for twice, it is no chapter.
            ...(chapters.length > 0 && { chapter: chapters.join() }),
          },
        }),
        "attachment"
      )
    )
  )
}
