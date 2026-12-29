import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
// The screens, whose records the minutes link to.
import "@/lib/tools"
import { answerSuggest } from "@/server/minutes/answer-suggest"

// The AI may read for 90 seconds (server/ai/anthropic.ts).
export const maxDuration = 120

// Asks the AI to suggest rows for a draft. It is a route and no server action: the
// actions of a page wait for each other, and this can take over a minute.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ minutesId: string }> }
) {
  return answerSuggest(request, {
    ctx: myContext,
    minutesId: (await params).minutesId,
  })
}
