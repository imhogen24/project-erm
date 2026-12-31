import type { Transaction } from "@imhogen/engine/audit"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import type { AppFeedbackAction } from "@/db/app-feedback-lists"
import { appFeedback, appFeedbackHistory } from "@/db/schema"
import { isStaff } from "@/server/staff/is-staff"

import { feedbackNotFound } from "./feedback-errors"

// Only IMHOGEN's staff read what everybody sent. Anyone else, finance staff too, is
// answered as if there were nothing here.
export async function requireFeedbackStaff(database: Reader, actor: string) {
  if (!(await isStaff(database, actor))) {
    throw feedbackNotFound()
  }
}

// One piece of feedback, held until the change is saved. Whoever comes first, a quote
// then never stands without the writer's yes.
export async function lockFeedback(transaction: Transaction, id: string) {
  const [feedback] = isUuid(id)
    ? await transaction
        .select()
        .from(appFeedback)
        .where(eq(appFeedback.id, id))
        .for("update")
    : []

  if (!feedback) {
    throw feedbackNotFound()
  }

  return feedback
}

export async function writeHistory(
  transaction: Transaction,
  line: {
    feedbackId: string
    actorId: string
    action: AppFeedbackAction
    quote?: string
    createdAt: Date
  }
) {
  await transaction.insert(appFeedbackHistory).values(line)
}

// What a feedback has once its quote is no longer public.
export const noQuote = {
  quote: null,
  quoteInstitution: null,
  publishedBy: null,
  publishedAt: null,
}
