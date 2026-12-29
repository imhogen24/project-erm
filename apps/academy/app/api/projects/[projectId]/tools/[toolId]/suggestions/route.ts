import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
// Register tools before looking up tool definitions.
import "@/lib/tools"
import { answerScreenCheck } from "@/server/screen-ai/answer-check"

// The AI may read for 90 seconds (server/ai/anthropic.ts).
export const maxDuration = 120

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string; toolId: string }> }
) {
  const { projectId, toolId } = await params

  return answerScreenCheck(request, {
    ctx: myContext,
    projectId,
    toolId: decodeURIComponent(toolId),
  })
}
