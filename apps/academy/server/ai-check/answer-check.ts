import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import {
  screenCheckMessages,
  type AskedForScreenCheck,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import type { AiProvider } from "@/server/ai/provider"
import { isOwn, statusOf } from "@/server/minutes/answer-suggest"

import { checkScreen } from "./check-screen"

const inputSchema = z.object({
  expectedUpdatedAt: z.iso
    .datetime()
    .transform((moment) => new Date(moment))
    .nullable()
    .optional(),
})

const say = (status: number, answer: AskedForScreenCheck) =>
  Response.json(answer, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  })

const refuse = (status: number, message: string) =>
  say(status, { status: "refused", message })

async function bodyOf(request: Request) {
  try {
    return inputSchema.safeParse(await request.json()).data
  } catch {
    return undefined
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

  const body = await bodyOf(request)

  if (!body) {
    return refuse(400, screenCheckMessages.failed)
  }

  try {
    const { count } = await checkScreen({
      ctx,
      input: {
        projectId,
        toolId,
        expectedUpdatedAt: body.expectedUpdatedAt,
      },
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
