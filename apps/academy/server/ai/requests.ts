import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { and, count, eq, gt, lte, notInArray, type SQL } from "drizzle-orm"

import type { AiPurpose } from "@/db/ai-lists"
import { aiRequests } from "@/db/schema"

import type { AiTokens } from "./ai-error"

// How often a project may ask: once at a time, and so many times in any 24 hours, those
// that failed too. Drafts of a chapter (chapter-requests.ts) and checks of a screen
// (screen-requests.ts) are counted apart, and every other helper together. The caller holds the project, so two people never both start one.

export const MOST_IN_A_DAY = 20

const DAY_MS = 24 * 60 * 60 * 1000

export const LONGEST_MS = 3 * 60 * 1000

export const CUT_OFF = "server_stopped"

export const aiMessages = {
  running: "Suggestions are being made already. Try again in a moment.",
  tooMany: `This project has asked ${MOST_IN_A_DAY} times in 24 hours. Try again later.`,
  off: "AI suggestions are not available right now.",
  failed: "The suggestions could not be made. Try again.",
}

type Request = {
  projectId: string
  purpose: AiPurpose
  askedBy: string
  model: string
  now: Date
}

export type Quota = {
  // Which requests of the project count together, and which of those run one at a time.
  counted: SQL
  oneAtATime?: SQL
  // One that runs longer was cut off with its server.
  longest: number
  // How many in any 24 hours. Left out, MOST_IN_A_DAY.
  most?: number
  messages: { running: string; tooMany: string }
}

const together: Quota = {
  counted: notInArray(aiRequests.purpose, ["chapter_draft", "screen_check"]),
  longest: LONGEST_MS,
  messages: aiMessages,
}

export const startRequest = (
  transaction: Transaction,
  request: Request & { minutesId: string }
): Promise<string> => startWithin(transaction, request, together)

export async function startWithin(
  transaction: Transaction,
  {
    now,
    ...request
  }: Request & { minutesId?: string; toolId?: string; notRead?: string[] },
  { counted, oneAtATime, longest, most = MOST_IN_A_DAY, messages }: Quota
): Promise<string> {
  const ofProject = and(eq(aiRequests.projectId, request.projectId), counted)
  const running = and(ofProject, oneAtATime, eq(aiRequests.state, "running"))

  await transaction
    .update(aiRequests)
    .set({ state: "failed", failureCode: CUT_OFF })
    .where(
      and(running, lte(aiRequests.askedAt, new Date(now.getTime() - longest)))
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
      and(ofProject, gt(aiRequests.askedAt, new Date(now.getTime() - DAY_MS)))
    )

  if (asked!.times >= most) {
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
