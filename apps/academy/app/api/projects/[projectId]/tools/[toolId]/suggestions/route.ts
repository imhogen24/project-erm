import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
// Registers every screen definition so the route can read the screen and its context.
import "@/lib/tools"
import { answerScreenCheck } from "@/server/ai-check/answer-check"

// The AI may read for 90 seconds (server/ai/anthropic.ts).
export const maxDuration = 120

// Asks the AI to check a screen and store suggestions. It is a route and no server action:
// the actions of a page wait for each other, and this can take over a minute.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string; toolId: string }> }
) {
  const { projectId, toolId } = await params

  return answerScreenCheck(request, {
    ctx: myContext,
    projectId,
    toolId,
  })
}
