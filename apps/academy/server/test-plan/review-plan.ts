import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { eq } from "drizzle-orm"

import { testPlanReviews, type TestPlanReview } from "@/db/schema"
import { planMessages, type ReviewedPlan } from "@/lib/test-plan"
import { revisionsFields, type ReasonFields } from "@/lib/thesis-feedback"
import { sendQueued } from "@/server/email/queued-email"
import { limitsNow } from "@/server/limits/read-limits"
import { holdOpenPhase, holdPhase } from "@/server/phases/hold-phase"
import { alreadySubmitted } from "@/server/phases/phase-errors"
import { assertSupervises } from "@/server/phases/supervises"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { endSilence } from "@/server/supervisors/replacements"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { auditPlan } from "./audit-plan"
import { planHashOf } from "./plan-content"
import { PLAN_WORKBOOK, planReviewsOf, testPlanNow } from "./plan-state"
import { planGaps, planRecordOf } from "./read-plan"
import {
  clearPlanWaiting,
  tellPlanApproved,
  tellPlanChanges,
  tellPlanWaiting,
} from "./tell-plan"

// The three steps of the approval of a test plan, all only while its phase is open.
// Nothing is locked by it: a hash of the content says what was asked for and approved.

const refused = (message: string) => new EngineError("INVALID_STATE", message)

const nextNumber = async ({ transaction, project }: InProject) =>
  ((await planReviewsOf(transaction, project.id)).at(-1)?.number ?? 0) + 1

// A student asks the supervisor to approve the plan as it is saved now.
export async function askForPlanApproval({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    await holdOpenPhase(inside, PLAN_WORKBOOK)

    const { transaction, actor, project } = inside
    const record = await planRecordOf(transaction, project, { hold: true })
    const contentHash = planHashOf(record?.payload)
    const limits = await limitsNow(transaction, projectId)
    const { problem, wrong } = await planGaps(transaction, record, limits)

    if (problem || contentHash === undefined) {
      throw refused(problem ?? planMessages.unfinished(1))
    }

    if (wrong > 0) {
      throw refused(planMessages.unfinished(wrong))
    }

    const { state } = await testPlanNow(transaction, projectId, record?.payload)

    if (state === "waiting") {
      throw refused(planMessages.waitingAlready)
    }

    if (state === "approved") {
      throw refused(planMessages.approvedAlready)
    }

    const [asked] = await transaction
      .insert(testPlanReviews)
      .values({
        projectId,
        workbook: PLAN_WORKBOOK,
        number: await nextNumber(inside),
        contentHash,
        askedBy: actor,
        askedAt: now,
      })
      .returning({ id: testPlanReviews.id })

    await auditPlan(inside, projectId, state, { review: "waiting" })

    return tellPlanWaiting(inside, asked!)
  })

  await sendQueued(ctx, emails)
}

type Decision = {
  projectId: string
  // The content the page showed: a plan is never decided that nobody saw.
  hash: string
}

// The plan the supervisor has in front of them, held, with the row that counts.
async function toDecide(
  inside: InProject,
  { hash }: Decision
): Promise<ReviewedPlan<TestPlanReview> & { row: TestPlanReview }> {
  await assertSupervises(inside)

  const { stored } = await holdPhase(inside, PLAN_WORKBOOK)

  if (stored.state !== "open") {
    throw alreadySubmitted()
  }

  const { transaction, actor, project } = inside
  const record = await planRecordOf(transaction, project, { hold: true })

  if (planHashOf(record?.payload) !== hash) {
    throw refused(planMessages.changedMeanwhile)
  }

  const { state, row } = await testPlanNow(
    transaction,
    project.id,
    record?.payload
  )

  if (!row || (state !== "waiting" && state !== "approved")) {
    throw refused(planMessages.notWaiting)
  }

  if (row.askedBy === actor) {
    throw refused(planMessages.ownRequest)
  }

  return { state, row }
}

export async function approvePlan({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision
  now?: Date
}): Promise<void> {
  const { projectId } = input

  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { state, row } = await toDecide(inside, input)

    if (state === "approved") {
      throw refused(planMessages.approvedAlready)
    }

    const { transaction, actor } = inside

    await transaction
      .update(testPlanReviews)
      .set({ decision: "approved", decidedBy: actor, decidedAt: now })
      .where(eq(testPlanReviews.id, row.id))
    await auditPlan(inside, projectId, state, { review: "approved" })
    await clearPlanWaiting(transaction, projectId)
    // It is an answer, so the team no longer asks for somebody who gives one.
    await endSilence({ transaction, actor }, { projectId, now })

    return tellPlanApproved(inside, row)
  })

  await sendQueued(ctx, emails)
}

// Asks for changes to a plan that waits, or to one that was approved, which keeps its
// approval as it was and gets a new row.
export async function askForPlanChanges({
  ctx,
  input: { reason, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision & ReasonFields
  now?: Date
}): Promise<void> {
  const { projectId } = input

  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { state, row } = await toDecide(inside, input)
    const parsed = revisionsFields.safeParse({ reason })

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { transaction, actor } = inside
    const { reason: comment } = parsed.data

    const decision = {
      decision: "changes",
      comment,
      decidedBy: actor,
      decidedAt: now,
    } as const

    const [decided] =
      state === "waiting"
        ? await transaction
            .update(testPlanReviews)
            .set(decision)
            .where(eq(testPlanReviews.id, row.id))
            .returning({ id: testPlanReviews.id })
        : await transaction
            .insert(testPlanReviews)
            .values({
              projectId,
              workbook: PLAN_WORKBOOK,
              number: await nextNumber(inside),
              contentHash: row.contentHash,
              askedBy: row.askedBy,
              askedAt: row.askedAt,
              ...decision,
            })
            .returning({ id: testPlanReviews.id })

    await auditPlan(inside, projectId, state, { review: "changes", comment })
    await clearPlanWaiting(transaction, projectId)
    await endSilence({ transaction, actor }, { projectId, now })

    return tellPlanChanges(inside, decided!, comment)
  })

  await sendQueued(ctx, emails)
}
