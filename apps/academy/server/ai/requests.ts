import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { and, count, eq, gt, lte } from "drizzle-orm"

import { aiRequests } from "@/db/schema"
import {
  MOST_SCREEN_CHECKS_IN_A_DAY,
  screenCheckMessages,
} from "@/lib/ai-check"

import type { AiTokens } from "./ai-error"

// How often a project may ask: minutes and screen checks are counted apart. Minutes allow
// once at a time per project and 20 times in any 24 hours. Screen checks allow once at a
// time per screen and 30 times in any 24 hours across all screens, failed ones included.
// The caller holds the project, so two people never both start one for the same target.

export const MOST_IN_A_DAY = 20

const DAY_MS = 24 * 60 * 60 * 1000

// One that runs longer was cut off with its server.
const LONGEST_MS = 3 * 60 * 1000

export const CUT_OFF = "server_stopped"

export const aiMessages = {
  running: "Suggestions are being made already. Try again in a moment.",
  tooMany: `This project has asked ${MOST_IN_A_DAY} times in 24 hours. Try again later.`,
  off: "AI suggestions are not available right now.",
  failed: "The suggestions could not be made. Try again.",
}

type RequestTarget =
  | { purpose: "minutes"; minutesId: string }
  | { purpose: "screen_check"; toolId: string }

export async function startRequest(
  transaction: Transaction,
  {
    now,
    ...request
  }: {
    projectId: string
    askedBy: string
    model: string
    now: Date
  } & RequestTarget
): Promise<string> {
  const ofProjectAndPurpose = and(
    eq(aiRequests.projectId, request.projectId),
    eq(aiRequests.purpose, request.purpose)
  )

  const running =
    request.purpose === "screen_check"
      ? and(
          ofProjectAndPurpose,
          eq(aiRequests.toolId, request.toolId),
          eq(aiRequests.state, "running")
        )
      : and(ofProjectAndPurpose, eq(aiRequests.state, "running"))

  const limit =
    request.purpose === "screen_check"
      ? MOST_SCREEN_CHECKS_IN_A_DAY
      : MOST_IN_A_DAY

  const messages =
    request.purpose === "screen_check" ? screenCheckMessages : aiMessages

  await transaction
    .update(aiRequests)
    .set({ state: "failed", failureCode: CUT_OFF })
    .where(
      and(
        running,
        lte(aiRequests.askedAt, new Date(now.getTime() - LONGEST_MS))
      )
    )

  const [other] = await transaction
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(running)

  if (other) {
    throw new EngineError("INVALID_STATE", messages.running)
  }

  const [asked] = await transaction
    .select({ times: count() })
    .from(aiRequests)
    .where(
      and(
        ofProjectAndPurpose,
        gt(aiRequests.askedAt, new Date(now.getTime() - DAY_MS))
      )
    )

  if (asked!.times >= limit) {
    throw new EngineError("LIMIT_EXCEEDED", messages.tooMany)
  }

  const [started] = await transaction
    .insert(aiRequests)
    .values({ ...request, askedAt: now })
    .returning({ id: aiRequests.id })

  return started!.id
}

// Ends a request that still runs. False for one that was given up meanwhile, whose answer
// comes too late.
export async function endRequest(
  database: Pick<Transaction, "update">,
  id: string,
  { failureCode, tokens }: { failureCode?: string; tokens?: AiTokens } = {}
): Promise<boolean> {
  const ended = await database
    .update(aiRequests)
    .set({
      state: failureCode === undefined ? "done" : "failed",
      failureCode: failureCode ?? null,
      ...tokens,
    })
    .where(and(eq(aiRequests.id, id), eq(aiRequests.state, "running")))
    .returning({ id: aiRequests.id })

  return ended.length > 0
}
