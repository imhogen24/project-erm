import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
import { orPageNotFound } from "@/lib/record-download"
// The tools, through which a screen's stored files are checked.
import "@/lib/tools"
import { clientScreenFile } from "@/server/clients/read-client-work"

// Sends an active client a file stored in the approved answers in force of one
// screen. Answers are never cached.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string; toolId: string }> }
) {
  const { projectId, toolId } = await params
  const ctx = await myContext()

  return orPageNotFound(() =>
    clientScreenFile({ ctx, input: { projectId, toolId, request } })
  )
}
