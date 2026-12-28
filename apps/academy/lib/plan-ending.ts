import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { PlanNoticeKind } from "@/db/closing-lists"
import { plans, type OwnLimits, type PlanKey } from "@/db/plans"

import { planOn, type OnPlan } from "./plan-passes"
import { daysBetween } from "./project-calendar"

// Pure rules for a paid plan ending, the closing fee when the last phase was submitted in
// time, and the plan after a refund. Days are YYYY-MM-DD in UTC, which is Ghana's time.

// Which message about the end of a paid plan is due today. Days left is the last day
// minus today. None for Academy Free, a plan without a last day, 15+ days before, or
// more than 7 days after.
export function planNoticeDue(
  today: string,
  { plan, endsOn }: OnPlan
): PlanNoticeKind | undefined {
  if (plan === "academy_free" || endsOn === null) {
    return undefined
  }

  const daysLeft = daysBetween(today, endsOn)

  if (daysLeft >= 4 && daysLeft <= 14) {
    return "first"
  }

  if (daysLeft >= 0 && daysLeft <= 3) {
    return "second"
  }

  if (daysLeft >= -7 && daysLeft <= -1) {
    return "ended"
  }

  return undefined
}

export type PlanEndNote = {
  kind: "ending" | "ended"
  text: string
}

// The note above the boxes on the page Plan: from 14 days before the last day, and after
// the last day until a new plan is bought.
export function planEndNote(
  today: string,
  { plan, endsOn }: OnPlan
): PlanEndNote | undefined {
  if (plan === "academy_free" || endsOn === null) {
    return undefined
  }

  const daysLeft = daysBetween(today, endsOn)
  const name = plans[plan].name
  const day = shownDay(endsOn)

  if (daysLeft >= 0 && daysLeft <= 14) {
    return { kind: "ending", text: `${name} ends on ${day}.` }
  }

  if (daysLeft < 0) {
    return {
      kind: "ended",
      text: `${name} ended on ${day}. The workspace is on Academy Free.`,
    }
  }

  return undefined
}

export type ClosingFeeDecision = {
  answer: "settled" | "nothing_owed" | "owed"
  // The plan whose rules include the closing fee, when one does (either in force now or
  // on the day the waiting last phase was submitted). Undefined when an own limit did.
  plan?: PlanKey
}

// What the closing fee check answers for the last phase. Checked in order; the first that
// fits counts:
// 1. The fee was paid, or the clean copy was unlocked before -> settled.
// 2. The plan in force (with own limits) includes the fee -> nothing_owed.
// 3. The last phase is in review, was submitted on or before the last day of a plan that
//    included the fee, and has not been sent back since -> nothing_owed.
// 4. Anything else on Academy Free -> owed.
export function closingFeeDecision({
  unlocked,
  workspace,
  today,
  lastPhaseSubmittedOn,
}: {
  unlocked: boolean
  workspace: { plan: PlanKey; planEndsOn: string | null; ownLimits: OwnLimits }
  today: string
  // UTC YYYY-MM-DD when the currently waiting submission of the last phase was sent, or
  // null if the last phase is not in review.
  lastPhaseSubmittedOn: string | null
}): ClosingFeeDecision {
  if (unlocked) {
    return { answer: "settled" }
  }

  const stored: OnPlan = {
    plan: workspace.plan,
    endsOn: workspace.planEndsOn,
  }

  const nowPlan = planOn(today, stored)

  if (!{ ...plans[nowPlan.plan].limits, ...workspace.ownLimits }.paysClosingFee) {
    return {
      answer: "nothing_owed",
      plan: !plans[nowPlan.plan].limits.paysClosingFee
        ? nowPlan.plan
        : undefined,
    }
  }

  if (lastPhaseSubmittedOn !== null) {
    const submittedPlan = planOn(lastPhaseSubmittedOn, stored)

    if (
      !{ ...plans[submittedPlan.plan].limits, ...workspace.ownLimits }
        .paysClosingFee
    ) {
      return {
        answer: "nothing_owed",
        plan: !plans[submittedPlan.plan].limits.paysClosingFee
          ? submittedPlan.plan
          : undefined,
      }
    }
  }

  return { answer: "owed" }
}

// The plan in force after a purchase is refunded on `today`: the workspace gets the plan
// and last day from before the purchase, which falls back to Academy Free once that last
// day has passed.
export const planAfterRefund = (today: string, before: OnPlan): OnPlan =>
  planOn(today, before)
