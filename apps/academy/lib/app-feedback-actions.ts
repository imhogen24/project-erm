"use server"

import type { FeedbackForm } from "@/lib/app-feedback"
import type { QuoteFields } from "@/lib/app-feedback-quote"
import { runChange, type SaveResult } from "@/lib/run-change"
import { publishQuote, takeQuoteOff } from "@/server/app-feedback/publish-quote"
import {
  allowQuote,
  takeQuoteBack,
} from "@/server/app-feedback/quote-permission"
import { markReviewed } from "@/server/app-feedback/review-feedback"
import { sendFeedback } from "@/server/app-feedback/send-feedback"

// Each change checks on the server who the person is and what they may do.

export async function sendFeedbackAction(
  formId: string,
  form: FeedbackForm
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await sendFeedback({ ctx, input: { ...form, formId } })
  })
}

export async function allowQuoteAction(
  feedbackId: string
): Promise<SaveResult> {
  return runChange((ctx) => allowQuote({ ctx, input: { feedbackId } }))
}

export async function takeQuoteBackAction(
  feedbackId: string
): Promise<SaveResult> {
  return runChange((ctx) => takeQuoteBack({ ctx, input: { feedbackId } }))
}

export async function markReviewedAction(
  feedbackId: string
): Promise<SaveResult> {
  return runChange((ctx) => markReviewed({ ctx, input: { feedbackId } }))
}

export async function publishQuoteAction(
  feedbackId: string,
  input: QuoteFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    publishQuote({ ctx, input: { ...input, feedbackId } })
  )
}

export async function takeQuoteOffAction(
  feedbackId: string
): Promise<SaveResult> {
  return runChange((ctx) => takeQuoteOff({ ctx, input: { feedbackId } }))
}
