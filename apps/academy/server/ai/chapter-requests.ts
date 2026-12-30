import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { aiRequests } from "@/db/schema"

import { MOST_IN_A_DAY, startWithin } from "./requests"

// How often a project may have a chapter or the slides drafted, which count together: one
// draft of a screen at a time, and so many in any 24 hours, those that failed too, apart from what the other helpers ask.

const PURPOSE = "chapter_draft"

// The call has 4 minutes and its route 5.
const LONGEST_MS = 6 * 60 * 1000

export const draftMessages = {
  running: "This chapter is being drafted already. Try again in a moment.",
  tooMany: `This project has asked for ${MOST_IN_A_DAY} drafts in 24 hours. Try again later.`,
  off: "AI drafts are not available right now.",
  failed: "The draft could not be made. Try again.",
  noWork: "There is no approved work to draft from yet.",
}

export const slidesRunning =
  "The slides are being drafted already. Try again in a moment."

export const startDraft = (
  transaction: Transaction,
  request: {
    projectId: string
    toolId: string
    notRead: string[]
    askedBy: string
    model: string
    now: Date
  },
  // What is said while the same screen is being drafted.
  running = draftMessages.running
): Promise<string> =>
  startWithin(
    transaction,
    { ...request, purpose: PURPOSE },
    {
      counted: eq(aiRequests.purpose, PURPOSE),
      oneAtATime: eq(aiRequests.toolId, request.toolId),
      longest: LONGEST_MS,
      messages: { ...draftMessages, running },
    }
  )
