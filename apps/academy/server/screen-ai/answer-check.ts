import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { AskedScreenSuggestions } from "@/lib/screen-ai/suggestions"
import type { AiProvider } from "@/server/ai/provider"
import { aiMessages } from "@/server/ai/requests"
import { isOwn, statusOf } from "@/server/minutes/answer-suggest"

import { checkScreenWithAi } from "./check-screen"

const inputSchema = z.strictObject({
  expectedUpdatedAt: z.iso.datetime().nullable(),
})

const say = (status: number, answer: AskedScreenSuggestions) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (status: number, message: string) =>
  say(status, { status: "refused", message })

async function inputOf(request: Request) {
  try {
    return inputSchema.safeParse(await request.json()).data
  } catch {
    return undefined
  }
}

export async function answerScreenCheck(
  request: Request,
  {
    ctx: contextOf,
    projectId,
    toolId,
    provider,
  }: {
    ctx: () => Promise<ActionContext>
    projectId: string
    toolId: string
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
    const { count, suggestions } = await checkScreenWithAi({
      ctx,
      input: {
        projectId,
        toolId,
        expectedUpdatedAt: input.expectedUpdatedAt
          ? new Date(input.expectedUpdatedAt)
          : null,
      },
      provider,
    })

    return say(200, { status: "done", count, suggestions })
  } catch (error) {
    if (isEngineError(error)) {
      return refuse(statusOf[error.code], error.message)
    }

    console.error(
      `Screen AI check failed before calling provider: ${error instanceof Error ? error.name : "fault"}`
    )

    return refuse(500, aiMessages.failed)
  }
}
