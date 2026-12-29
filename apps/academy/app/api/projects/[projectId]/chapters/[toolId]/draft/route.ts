import type { NextRequest } from "next/server"

import { myContext } from "@/lib/projects"
// The screens, whose approved work it reads.
import "@/lib/tools"
import { answerDraft } from "@/server/thesis/draft/answer-draft"

// The AI may write for 240 seconds (server/thesis/draft/draft-chapter.ts).
export const maxDuration = 300

// Asks the AI to draft the sections of a chapter from approved work. It is a route and no
// server action: the actions of a page wait for each other, and this can take minutes.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string; toolId: string }> }
) {
  return answerDraft(request, { ctx: myContext, input: await params })
}
