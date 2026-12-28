"use client"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import { plans } from "@/lib/plan-passes"
import { cancelPurchaseAction } from "@/lib/plan-actions"
import { PLAN_BOX_ID } from "@/lib/plan-page"
import type { PaidPlan } from "@/lib/plan-prices"

// Secondary button in the Purchase box that asks before ending an unsettled purchase.
// Focus moves to the Plan box once Purchase disappears.
export function CancelPurchase({
  workspaceId,
  purchaseId,
  plan,
  payers,
  paid,
}: {
  workspaceId: string
  purchaseId: string
  plan: PaidPlan
  payers: string[]
  paid?: string
}) {
  const consequence =
    paid && payers.length > 0
      ? payers.length === 1
        ? `IMHOGEN will refund ${paid} to ${payers[0]}.`
        : `IMHOGEN will refund ${paid} to the ${payers.length} people who paid.`
      : undefined

  return (
    <AskFirst
      trigger={
        <Button size="sm" variant="secondary">
          Cancel purchase
        </Button>
      }
      title={`Cancel the purchase of ${plans[plan].name}?`}
      consequence={consequence}
      keep="Keep purchase"
      button="Cancel purchase"
      busyButton="Cancelling…"
      variant="destructive"
      focusAfter={PLAN_BOX_ID}
      readAgain
      run={() => cancelPurchaseAction(workspaceId, purchaseId)}
    />
  )
}
