"use server"

// The tools and the app definition, which a phase's screens are checked against.
import "@/lib/tools"

import type {
  ExplainTestFields,
  MarkFields,
  PutBackFields,
  RejectChangeFields,
  RequestChangeFields,
  SendBackPhaseFields,
  SignFields,
  ThesisOnlyFields,
} from "@/lib/phase-fields"
import type { ReviewMinutesSettingFields } from "@/lib/minutes/review-minutes"
import type { LimitFields } from "@/lib/project-limits"
import { REVIEWS_PATH } from "@/lib/project-paths"
import { runChange, type SaveResult } from "@/lib/run-change"
import { changeLimit } from "@/server/limits/change-limit"
import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"
import { askForChange, withdrawChange } from "@/server/phases/ask-change"
import { approveChange, rejectChange } from "@/server/phases/decide-change"
import {
  agreeMark,
  answerMark,
  askMarkAgain,
} from "@/server/phases/decide-mark"
import {
  approvePhase,
  openThesisOnly,
  sendBackPhase,
} from "@/server/phases/decide-phase"
import { explainTest } from "@/server/phases/explain-test"
import { putVersionBack } from "@/server/phases/put-back"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"

// A phase of a project, as its page names it.
type OfPhase = { projectId: string; workbook: string }

// Each change checks on the server that the signed-in person may make it, and
// works the phase out again. Only what the page sends is passed on: a caller can
// send more.

export async function tickReleaseAction(
  { projectId, workbook }: OfPhase,
  item: string,
  isChecked: boolean
): Promise<SaveResult> {
  return runChange((ctx) =>
    tickRelease({
      ctx,
      input: { projectId, workbook, item, isChecked: isChecked === true },
    })
  )
}

export async function signPhaseAction(
  { projectId, workbook }: OfPhase,
  { role, version }: { role: string; version: string },
  { comment }: SignFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    signPhase({ ctx, input: { projectId, workbook, role, version, comment } })
  )
}

export async function submitPhaseAction({
  projectId,
  workbook,
}: OfPhase): Promise<SaveResult> {
  return runChange((ctx) =>
    submitPhase({ ctx, input: { projectId, workbook } })
  )
}

// The same, asking for a thesis-only pass while tests still fail.
export async function submitForThesisOnlyAction({
  projectId,
  workbook,
}: OfPhase): Promise<SaveResult> {
  return runChange((ctx) =>
    submitPhase({ ctx, input: { projectId, workbook, asksThesisOnly: true } })
  )
}

export async function explainTestAction(
  { projectId, workbook }: OfPhase,
  testId: string,
  { why, next }: ExplainTestFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    explainTest({ ctx, input: { projectId, workbook, testId, why, next } })
  )
}

// The supervisor goes on to the phases that wait for them.
export async function sendBackPhaseAction(
  { projectId, workbook }: OfPhase,
  submissionId: string,
  { reason }: SendBackPhaseFields
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await sendBackPhase({
      ctx,
      input: { projectId, workbook, submissionId, reason },
    })

    return { path: REVIEWS_PATH }
  })
}

export async function approvePhaseAction(
  { projectId, workbook }: OfPhase,
  submissionId: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await approvePhase({ ctx, input: { projectId, workbook, submissionId } })

    return { path: REVIEWS_PATH }
  })
}

export async function openThesisOnlyAction(
  { projectId, workbook }: OfPhase,
  submissionId: string,
  { usedUp, reason }: ThesisOnlyFields
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await openThesisOnly({
      ctx,
      input: { projectId, workbook, submissionId, usedUp, reason },
    })

    return { path: REVIEWS_PATH }
  })
}

export async function askForChangeAction(
  { projectId, workbook }: OfPhase,
  { reason, screens, affectedIds }: RequestChangeFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    askForChange({
      ctx,
      input: { projectId, workbook, reason, screens, affectedIds },
    })
  )
}

export async function withdrawChangeAction(
  projectId: string,
  requestId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    withdrawChange({ ctx, input: { projectId, requestId } })
  )
}

// After either decision the supervisor goes on to what waits for them.
export async function approveChangeAction(
  projectId: string,
  requestId: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await approveChange({ ctx, input: { projectId, requestId } })

    return { path: REVIEWS_PATH }
  })
}

export async function rejectChangeAction(
  projectId: string,
  requestId: string,
  { reason }: RejectChangeFields
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await rejectChange({ ctx, input: { projectId, requestId, reason } })

    return { path: REVIEWS_PATH }
  })
}

// The supervisor stays: the page shows the version in force again.
export async function putVersionBackAction(
  projectId: string,
  requestId: string,
  { reason }: PutBackFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    putVersionBack({ ctx, input: { projectId, requestId, reason } })
  )
}

export async function answerMarkAction(
  projectId: string,
  markId: string,
  { reason }: MarkFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    answerMark({ ctx, input: { projectId, markId, reason } })
  )
}

// A mark, and when the answer on the page was given.
type OfAnswer = { projectId: string; markId: string; answeredAt: Date }

// After either answer the supervisor goes on to what waits for them.
export async function agreeMarkAction({
  projectId,
  markId,
  answeredAt,
}: OfAnswer): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await agreeMark({
      ctx,
      input: { projectId, markId, answeredAt: new Date(answeredAt) },
    })

    return { path: REVIEWS_PATH }
  })
}

export async function askMarkAgainAction(
  { projectId, markId, answeredAt }: OfAnswer,
  { reason }: MarkFields
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await askMarkAgain({
      ctx,
      input: { projectId, markId, answeredAt: new Date(answeredAt), reason },
    })

    return { path: REVIEWS_PATH }
  })
}

export async function changeLimitAction(
  projectId: string,
  limit: string,
  { value, reason }: LimitFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    changeLimit({ ctx, input: { projectId, limit, value, reason } })
  )
}

export async function changeReviewMinutesSettingAction(
  projectId: string,
  required: boolean,
  { reason }: ReviewMinutesSettingFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    changeReviewMinutesSetting({
      ctx,
      input: { projectId, required: required === true, reason },
    })
  )
}
