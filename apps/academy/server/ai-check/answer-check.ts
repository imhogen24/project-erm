import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError, type EngineErrorCode } from "@imhogen/engine/errors"
import { z } from "zod"

import { env } from "@/env"
import {
  screenCheckMessages,
  type AskedForScreenCheck,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import type { AiProvider } from "@/server/ai/provider"

import { checkScreen } from "./check-screen"

const inputSchema = z.object({})

const statusOf: Record<EngineErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INVALID_STATE: 409,
  INVALID_INPUT: 400,
  LIMIT_EXCEEDED: 403,
}

const say = (status: number, answer: AskedForScreenCheck) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (status: number, message: string) =>
  say(status, { status: "refused", message })

// Whether a page of the app itself sent it. The request signs in by cookie, which a
// browser may send along from another website too.
function isOwn(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim()

  return (
    request.headers.get("origin") === new URL(env.BETTER_AUTH_URL).origin &&
    type?.toLowerCase() === "application/json"
  )
}

async function hasValidBody(request: Request): Promise<boolean> {
  try {
    return inputSchema.safeParse(await request.json()).success
  } catch {
    return false
  }
}

// Answers a POST asking the AI to check one screen. `ctx` is only asked for once the
// request is the app's own.
export async function answerScreenCheck(
  request: Request,
  {
    ctx: contextOf,
    projectId,
    toolId,
    provider,
    checks,
    now,
  }: {
    ctx: () => Promise<ActionContext>
    projectId: string
    toolId: string
    provider?: AiProvider
    checks?: readonly WorkbookAiCheck[]
    now?: Date
  }
): Promise<Response> {
  if (!isOwn(request)) {
    return refuse(403, screenCheckMessages.failed)
  }

  const ctx = await contextOf()

  if (!(await hasValidBody(request))) {
    return refuse(400, screenCheckMessages.failed)
  }

  try {
    const { count } = await checkScreen({
      ctx,
      input: { projectId, toolId },
      provider,
      checks,
      now,
    })

    return say(200, { status: "done", count })
  } catch (error) {
    if (isEngineError(error)) {
      return refuse(statusOf[error.code], error.message)
    }

    // A fault before the AI was asked. Never quote the error message, which may hold an answer.
    console.error(
      `Screen check was not asked for: ${error instanceof Error ? error.name : "fault"}`
    )

    return refuse(500, screenCheckMessages.failed)
  }
}
