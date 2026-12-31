import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { appFeedback } from "@/db/schema"

import {
  lockFeedback,
  requireFeedbackStaff,
  writeHistory,
} from "./lock-feedback"

// IMHOGEN's staff have read it. A second press changes nothing.
export async function markReviewed({
  ctx: { database, actor },
  input: { feedbackId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { feedbackId: string }
  now?: Date
}): Promise<void> {
  await requireFeedbackStaff(database, actor)

  await database.transaction(async (transaction) => {
    const feedback = await lockFeedback(transaction, feedbackId)

    if (feedback.reviewedAt) {
      return
    }

    await transaction
      .update(appFeedback)
      .set({ reviewedBy: actor, reviewedAt: now })
      .where(eq(appFeedback.id, feedbackId))
    await writeHistory(transaction, {
      feedbackId,
      actorId: actor,
      action: "reviewed",
      createdAt: now,
    })
  })
}
