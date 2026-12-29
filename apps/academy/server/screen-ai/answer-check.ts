import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError, type EngineErrorCode } from "@imhogen/engine/errors"
import { z } from "zod"

import { env } from "@/env"
import type { AskedScreenSuggestions } from "@/lib/screen-ai/suggestions"
import type { AiProvider } from "@/server/ai/provider"
import { aiMessages } from "@/server/ai/requests"

import { checkScreenWithAi } from "./check-screen"

const inputSchema = z.strictObject({
  expectedUpdatedAt: z.iso.datetime().nullable(),
})

const statusOf: Record<EngineErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INVALID_STATE: 409,
  INVALID_INPUT: 400,
  LIMIT_EXCEEDED: 403,
}

const say = (status: number, answer: AskedScreenSuggestions) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (status: number, message: string) =>
  say(status, { status: "refused", message })

function isOwn(request: Request) {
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
