import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { and, count, eq, gt, lte } from "drizzle-orm"

import type { AiPurpose } from "@/db/ai-lists"
import { aiRequests } from "@/db/schema"

import type { AiTokens } from "./ai-error"

// How often a project may ask, for every helper together: once at a time, and so many
// times in any 24 hours, those that failed too. The caller holds the project, so two
// people never both start one.

export const MOST_IN_A_DAY = 20

export const SCREEN_MOST_IN_A_DAY = 30

const DAY_MS = 24 * 60 * 60 * 1000

// One that runs longer was cut off with its server.
const LONGEST_MS = 3 * 60 * 1000

export const CUT_OFF = "server_stopped"

export const tooManyMessage = (most: number) =>
  `This project has asked ${most} times in 24 hours. Try again later.`

export const aiMessages = {
  running: "Suggestions are being made already. Try again in a moment.",
  tooMany: tooManyMessage(MOST_IN_A_DAY),
  off: "AI suggestions are not available right now.",
  failed: "The suggestions could not be made. Try again.",
}

export async function startRequest(
  transaction: Transaction,
  {
    now,
    mostInADay = MOST_IN_A_DAY,
    ...request
  }: {
    projectId: string
    purpose: AiPurpose
    minutesId?: string
    toolId?: string
    askedBy: string
    model: string
    now: Date
    mostInADay?: number
  }
): Promise<string> {
  const ofProject = eq(aiRequests.projectId, request.projectId)
  const running = and(ofProject, eq(aiRequests.state, "running"))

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
    throw new EngineError("INVALID_STATE", aiMessages.running)
  }

  const [asked] = await transaction
    .select({ times: count() })
    .from(aiRequests)
    .where(
      and(
        ofProject,
        // Minutes and screens each have their own number a day.
        eq(aiRequests.purpose, request.purpose),
        gt(aiRequests.askedAt, new Date(now.getTime() - DAY_MS))
      )
    )

  if (asked!.times >= mostInADay) {
    throw new EngineError("LIMIT_EXCEEDED", tooManyMessage(mostInADay))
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
