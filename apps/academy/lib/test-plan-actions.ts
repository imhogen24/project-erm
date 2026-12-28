"use server"

// The tools and the app definition, which the plan is read with.
import "@/lib/tools"

import { runChange, type SaveResult } from "@/lib/run-change"
import type { ReasonFields } from "@/lib/thesis-feedback"
import {
  approvePlan,
  askForPlanApproval,
  askForPlanChanges,
} from "@/server/test-plan/review-plan"

// Each step checks on the server that the signed-in person may take it, and works the
// plan out again. Only what the page sends is passed on: a caller can send more.

// With the content the page showed, so nobody decides what they did not see.
type OfPlan = { projectId: string; hash: string }

export async function askForPlanApprovalAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => askForPlanApproval({ ctx, input: { projectId } }))
}

export async function approvePlanAction({
  projectId,
  hash,
}: OfPlan): Promise<SaveResult> {
  return runChange((ctx) => approvePlan({ ctx, input: { projectId, hash } }))
}

export async function askForPlanChangesAction(
  { projectId, hash }: OfPlan,
  { reason }: ReasonFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    askForPlanChanges({ ctx, input: { projectId, hash, reason } })
  )
}
