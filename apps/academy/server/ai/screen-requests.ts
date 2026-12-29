import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { aiRequests } from "@/db/schema"

import { startWithin } from "./requests"

// How often a project may have its screens checked: one check of a screen at a time, and
// so many in any 24 hours, those that failed too, apart from what the other helpers ask.

const PURPOSE = "screen"

export const SCREEN_MOST_IN_A_DAY = 30

// The call has 90 seconds and its route 2 minutes.
const LONGEST_MS = 3 * 60 * 1000

export const screenRequestMessages = {
  running: "This screen is being checked already. Try again in a moment.",
  tooMany: `This project has asked ${SCREEN_MOST_IN_A_DAY} times in 24 hours. Try again later.`,
}

export const startScreenRequest = (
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
      most: SCREEN_MOST_IN_A_DAY,
      longest: LONGEST_MS,
      messages: screenRequestMessages,
    }
  )
