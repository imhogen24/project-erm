import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError, type EngineErrorCode } from "@imhogen/engine/errors"

import { env } from "@/env"
import { screenAiMessages, type AskedForScreenAi } from "@/lib/screen-ai/types"
import type { AiProvider } from "@/server/ai/provider"

import { checkScreen } from "./check-screen"

const statusOf: Record<EngineErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INVALID_STATE: 409,
  INVALID_INPUT: 400,
  LIMIT_EXCEEDED: 403,
}

const say = (status: number, answer: AskedForScreenAi) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (status: number, message: string) =>
  say(status, { status: "refused", message })

// Only accepts JSON requests sent from the app's own origin.
function isOwn(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim()

  return (
    request.headers.get("origin") === new URL(env.BETTER_AUTH_URL).origin &&
    type?.toLowerCase() === "application/json"
  )
}

export async function answerScreenAiCheck(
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
    return refuse(403, screenAiMessages.failed)
  }

  const ctx = await contextOf()

  try {
    const { count } = await checkScreen({
      ctx,
      input: { projectId, toolId },
      provider,
    })

    return say(200, { status: "done", count })
  } catch (error) {
    if (isEngineError(error)) {
      return refuse(statusOf[error.code], error.message)
    }

    console.error(
      `Screen AI check was not run: ${error instanceof Error ? error.name : "fault"}`
    )

    return refuse(500, screenAiMessages.failed)
  }
}
