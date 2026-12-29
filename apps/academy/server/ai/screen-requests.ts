import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { aiRequests } from "@/db/schema"
import {
  MOST_SCREEN_CHECKS_IN_A_DAY,
  screenCheckMessages,
} from "@/lib/ai-check"

import { LONGEST_MS, startWithin } from "./requests"

// How often a project may have its screens checked: one check of a screen at a time, and so
// many in any 24 hours over all its screens, those that failed too, apart from what the
// other helpers ask.

const PURPOSE = "screen_check"

export const startScreenCheck = (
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
      most: MOST_SCREEN_CHECKS_IN_A_DAY,
      messages: screenCheckMessages,
    }
  )
