import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
// Register all screens before looking up a tool.
import "@/lib/tools"
import { answerScreenAiCheck } from "@/server/screen-ai/answer-check"

// The AI may read for 90 seconds (server/ai/anthropic.ts).
export const maxDuration = 120

// Runs the screen AI check (warnings & advice). A route rather than a server action
// because server actions on a page wait for each other.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string; toolId: string }> }
) {
  const { projectId, toolId } = await params

  return answerScreenAiCheck(request, {
    ctx: myContext,
    projectId,
    toolId,
  })
}
