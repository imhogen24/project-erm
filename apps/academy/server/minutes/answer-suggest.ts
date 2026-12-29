import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError, type EngineErrorCode } from "@imhogen/engine/errors"
import { z } from "zod"

import { env } from "@/env"
import type { AskedForSuggestions } from "@/lib/minutes/suggestions"
import type { AiProvider } from "@/server/ai/provider"
import { aiMessages } from "@/server/ai/requests"

import { suggestItems, TranscriptError } from "./suggest-items"

const inputSchema = z.object({
  projectId: z.string(),
  expectedSavedAt: z.iso.datetime(),
  transcript: z.string(),
})

export const statusOf: Record<EngineErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INVALID_STATE: 409,
  INVALID_INPUT: 400,
  LIMIT_EXCEEDED: 403,
}

const say = (status: number, answer: AskedForSuggestions) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (
  status: number,
  message: string,
  field?: { field: "transcript" }
) => say(status, { status: "refused", message, ...field })

// Whether a page of the app itself sent it. The request signs in by cookie, which a
// browser may send along from another website too.
export function isOwn(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim()

  return (
    request.headers.get("origin") === new URL(env.BETTER_AUTH_URL).origin &&
    type?.toLowerCase() === "application/json"
  )
}

async function inputOf(request: Request) {
  try {
    return inputSchema.safeParse(await request.json()).data
  } catch {
    return undefined
  }
}

// Answers the dialog Suggest items. `ctx` is only asked for once the request is the
// app's own.
export async function answerSuggest(
  request: Request,
  {
    ctx: contextOf,
    minutesId,
    provider,
  }: {
    ctx: () => Promise<ActionContext>
    minutesId: string
    // Left out, the one that is connected.
    provider?: AiProvider
  }
): Promise<Response> {
  if (!isOwn(request)) {
    return refuse(403, aiMessages.failed)
  }

  const ctx = await contextOf()
  const input = await inputOf(request)

  if (!input) {
    return refuse(400, aiMessages.failed)
  }

  try {
    const { count } = await suggestItems({
      ctx,
      input: {
        ...input,
        minutesId,
        expectedSavedAt: new Date(input.expectedSavedAt),
      },
      provider,
    })

    return say(200, { status: "done", count })
  } catch (error) {
    if (isEngineError(error)) {
      return refuse(
        statusOf[error.code],
        error.message,
        error instanceof TranscriptError ? { field: "transcript" } : undefined
      )
    }

    // A fault before the AI was asked. The error may quote the minutes.
    console.error(
      `Suggestions were not asked for: ${error instanceof Error ? error.name : "fault"}`
    )

    return refuse(500, aiMessages.failed)
  }
}
