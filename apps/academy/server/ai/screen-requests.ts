import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { aiRequests } from "@/db/schema"

import { aiMessages, startWithin } from "./requests"

// How often a project may have its screens checked: one check of a screen at a time, and so
// many in any 24 hours, those that failed too, apart from what the other helpers ask.

const PURPOSE = "screen"

export const MOST_CHECKS_IN_A_DAY = 30

const LONGEST_MS = 3 * 60 * 1000

export const checkMessages = {
  running: aiMessages.running,
  tooMany: `This project has asked ${MOST_CHECKS_IN_A_DAY} times in 24 hours. Try again later.`,
}

export const startCheck = (
  transaction: Transaction,
  request: {
    projectId: string
    toolId: string
    askedBy: string
    model: string
    now: Date
  }
): Promise<string> =>
  startWithin(
    transaction,
    { ...request, purpose: PURPOSE },
    {
      counted: eq(aiRequests.purpose, PURPOSE),
      oneAtATime: eq(aiRequests.toolId, request.toolId),
      longest: LONGEST_MS,
      most: MOST_CHECKS_IN_A_DAY,
      messages: checkMessages,
    }
  )
