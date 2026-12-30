import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"

import { isSlides } from "@/lib/tool-id"
import { draftMessages } from "@/server/ai/chapter-requests"
import type { AiProvider } from "@/server/ai/provider"
import { isOwn, statusOf } from "@/server/minutes/answer-suggest"
import { draftSlides } from "@/server/thesis/slides/draft-slides"

import { draftChapter, type DraftInput } from "./draft-chapter"

export type AskedForDraft =
  // How many sections wait now that did not before.
  { status: "done"; count: number } | { status: "refused"; message: string }

const say = (status: number, answer: AskedForDraft) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (status: number, message: string) =>
  say(status, { status: "refused", message })

// Answers a request to draft a chapter or the slides. Its address says which, and nothing in its body
// is read. `ctx` is only asked for once the request is the app's own.
export async function answerDraft(
  request: Request,
  {
    ctx,
    input,
    provider,
  }: {
    ctx: () => Promise<ActionContext>
    input: DraftInput
    // Left out, the one that is connected.
    provider?: AiProvider
  }
): Promise<Response> {
  if (!isOwn(request)) {
    return refuse(403, draftMessages.failed)
  }

  const asker = await ctx()

  try {
    return say(200, {
      status: "done",
      ...(await (isSlides(input.toolId) ? draftSlides : draftChapter)({
        ctx: asker,
        input,
        provider,
      })),
    })
  } catch (error) {
    if (isEngineError(error)) {
      return refuse(statusOf[error.code], error.message)
    }

    // A fault before the AI was asked. The error may quote approved work.
    console.error(
      `A draft was not asked for: ${error instanceof Error ? error.name : "fault"}`
    )

    return refuse(500, draftMessages.failed)
  }
}
