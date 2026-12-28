import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, desc, eq } from "drizzle-orm"

import {
  phaseSubmissions,
  projectPhases,
  testPlanReviews,
  type TestPlanReview,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  planReviewOf,
  type ReviewedPlan,
  type TestPlanState,
} from "@/lib/test-plan"
import { DOE_PLAN } from "@/lib/tool-id"
import { keptVersionsOf } from "@/server/phases/kept-versions"

import { planHashOf } from "./plan-content"

// The phase the test plan is in.
export const PLAN_WORKBOOK = "04F" satisfies Workbook

export const hasTestPlan = (workbook: string | undefined) =>
  workbook === PLAN_WORKBOOK

// Every request for approval of a project's plan and what was decided, the oldest first.
export const planReviewsOf = (
  database: Reader,
  projectId: string
): Promise<TestPlanReview[]> =>
  database
    .select()
    .from(testPlanReviews)
    .where(
      and(
        eq(testPlanReviews.projectId, projectId),
        eq(testPlanReviews.workbook, PLAN_WORKBOOK)
      )
    )
    .orderBy(asc(testPlanReviews.number))

// Where a plan with these answers stood when its phase was approved: by the decisions
// made until then. A later one, in a change that was put back, does not count.
export async function testPlanThen(
  database: Reader,
  projectId: string,
  payload: JsonObject | undefined,
  approvedAt: Date
): Promise<ReviewedPlan<TestPlanReview>> {
  const reviews = await planReviewsOf(database, projectId)

  return planReviewOf(
    planHashOf(payload),
    reviews.filter(({ decidedAt }) => decidedAt && decidedAt <= approvedAt)
  )
}

// When the work of the phase was approved that is in force: its version that is kept, or
// else the last approval, as for its limits (server/limits/limits-of-phase.ts). None
// while the phase is not approved.
async function approvedAtOf(
  database: Reader,
  projectId: string
): Promise<Date | undefined> {
  const at = { projectId, workbook: PLAN_WORKBOOK } as const

  const [phase] = await database
    .select({ state: projectPhases.state, version: projectPhases.version })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, PLAN_WORKBOOK)
      )
    )

  if (phase?.state !== "approved") {
    return undefined
  }

  const back = (await keptVersionsOf(database, at)).find(
    ({ number }) => number === phase.version
  )

  if (back) {
    return back.approvedAt
  }

  const [last] = await database
    .select({ decidedAt: phaseSubmissions.decidedAt })
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, PLAN_WORKBOOK),
        eq(phaseSubmissions.decision, "approved")
      )
    )
    .orderBy(desc(phaseSubmissions.submittedAt))
    .limit(1)

  return last?.decidedAt ?? undefined
}

// Where the plan with these answers stands: now, or as its phase was approved.
export async function testPlanNow(
  database: Reader,
  projectId: string,
  payload: JsonObject | undefined
): Promise<ReviewedPlan<TestPlanReview>> {
  const approvedAt = await approvedAtOf(database, projectId)

  return approvedAt
    ? testPlanThen(database, projectId, payload, approvedAt)
    : planReviewOf(
        planHashOf(payload),
        await planReviewsOf(database, projectId)
      )
}

// What the checks of a phase and the sums of its screens read of it, for the workbook
// that has a test plan.
export async function testPlanFor(
  database: Reader,
  { projectId, workbook }: { projectId: string; workbook: string | undefined },
  answers: Readonly<Record<string, JsonObject | undefined>>,
  approvedAt?: Date
): Promise<{ testPlan?: TestPlanState }> {
  if (!hasTestPlan(workbook)) {
    return {}
  }

  const payload = answers[DOE_PLAN]

  const { state } = approvedAt
    ? await testPlanThen(database, projectId, payload, approvedAt)
    : await testPlanNow(database, projectId, payload)

  return { testPlan: state }
}
