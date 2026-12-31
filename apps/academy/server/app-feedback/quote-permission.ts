import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { appFeedback } from "@/db/schema"
import { couldBeQuote, feedbackMessages } from "@/lib/app-feedback"
import { whatWorks } from "@/lib/website"

import { cannotPublish, feedbackNotFound } from "./feedback-errors"
import { lockFeedback, noQuote, writeHistory } from "./lock-feedback"

type Change = {
  ctx: ActionContext
  input: { feedbackId: string }
  hasQuotes?: boolean
  now?: Date
}

// The writer's own, locked. Somebody else's is not there.
async function lockOwn(
  transaction: Transaction,
  { feedbackId, actor }: { feedbackId: string; actor: string }
) {
  const feedback = await lockFeedback(transaction, feedbackId)

  if (feedback.personId !== actor) {
    throw feedbackNotFound()
  }

  return feedback
}

// The writer lets staff publish words from it. It publishes nothing by itself.
export async function allowQuote({
  ctx: { database, actor },
  input: { feedbackId },
  hasQuotes = whatWorks.publicQuotes,
  now = new Date(),
}: Change): Promise<void> {
  if (!hasQuotes) {
    throw feedbackNotFound()
  }

  await database.transaction(async (transaction) => {
    const feedback = await lockOwn(transaction, { feedbackId, actor })

    if (feedback.allowsQuote) {
      return
    }

    if (!couldBeQuote(feedback)) {
      throw cannotPublish(feedbackMessages.permission)
    }

    await transaction
      .update(appFeedback)
      .set({ allowsQuote: true })
      .where(eq(appFeedback.id, feedbackId))
    await writeHistory(transaction, {
      feedbackId,
      actorId: actor,
      action: "quote_allowed",
      createdAt: now,
    })
  })
}

// The writer takes the permission back, and the quote is gone in the same moment.
export async function takeQuoteBack({
  ctx: { database, actor },
  input: { feedbackId },
  hasQuotes = whatWorks.publicQuotes,
  now = new Date(),
}: Change): Promise<void> {
  if (!hasQuotes) {
    throw feedbackNotFound()
  }

  await database.transaction(async (transaction) => {
    const feedback = await lockOwn(transaction, { feedbackId, actor })

    if (!feedback.allowsQuote) {
      return
    }

    await transaction
      .update(appFeedback)
      .set({ allowsQuote: false, ...noQuote })
      .where(eq(appFeedback.id, feedbackId))
    await writeHistory(transaction, {
      feedbackId,
      actorId: actor,
      action: "quote_taken_back",
      createdAt: now,
    })
  })
}
