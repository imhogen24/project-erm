"use server"

// The tools and the app definition, which the chapters are read with.
import "@/lib/tools"

import { runChange, type SaveResult } from "@/lib/run-change"
import type { FeedbackFields, ReasonFields } from "@/lib/thesis-feedback"
import type { SupervisorReview } from "@/lib/thesis-review"
import {
  answerFeedback,
  askFeedbackAgain,
  closeFeedback,
  logFeedback,
} from "@/server/thesis/feedback"
import {
  approveChapter,
  askForRevisions,
  handOverChapter,
} from "@/server/thesis/review-chapter"

// Each step checks on the server that the signed-in person may take it, and works the
// chapter out again. Only what the page sends is passed on: a caller can send more.

type OfChapter = { projectId: string; toolId: string }

// With what the page showed, so nobody decides what they did not see.
type OfReview = OfChapter & { hash: string; seen: SupervisorReview }

type OfPoint = { projectId: string; feedbackId: string }

export async function handOverChapterAction({
  projectId,
  toolId,
}: OfChapter): Promise<SaveResult> {
  return runChange((ctx) =>
    handOverChapter({ ctx, input: { projectId, toolId } })
  )
}

export async function approveChapterAction({
  projectId,
  toolId,
  hash,
  seen,
}: OfReview): Promise<SaveResult> {
  return runChange((ctx) =>
    approveChapter({ ctx, input: { projectId, toolId, hash, seen } })
  )
}

export async function askForRevisionsAction(
  { projectId, toolId, hash, seen }: OfReview,
  { reason }: ReasonFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    askForRevisions({ ctx, input: { projectId, toolId, hash, seen, reason } })
  )
}

export async function logFeedbackAction(
  projectId: string,
  { comment, saidBy, chapters, owners, targetDate }: FeedbackFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    logFeedback({
      ctx,
      input: { projectId, comment, saidBy, chapters, owners, targetDate },
    })
  )
}

export async function answerFeedbackAction(
  { projectId, feedbackId }: OfPoint,
  { reason }: ReasonFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    answerFeedback({ ctx, input: { projectId, feedbackId, reason } })
  )
}

export async function askFeedbackAgainAction(
  { projectId, feedbackId, answeredAt }: OfPoint & { answeredAt: Date },
  { reason }: ReasonFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    askFeedbackAgain({
      ctx,
      input: {
        projectId,
        feedbackId,
        reason,
        answeredAt: new Date(answeredAt),
      },
    })
  )
}

export async function closeFeedbackAction({
  projectId,
  feedbackId,
}: OfPoint): Promise<SaveResult> {
  return runChange((ctx) =>
    closeFeedback({ ctx, input: { projectId, feedbackId } })
  )
}
