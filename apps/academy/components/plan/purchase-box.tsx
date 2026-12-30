import type { ReactNode } from "react"

import { shareParts, shareWords } from "@/components/closing-fee/shares-box"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookMoneyPanel } from "@/components/look/money-panel"
import { CancelPurchase } from "@/components/plan/cancel-purchase"
import { closingFeeStateNames } from "@/lib/closing-payment"
import type { PurchaseView } from "@/lib/plan-page"

// The purchase that was started and is not settled: how much of it is left, and the buttons
// that pay it, change it and cancel it.
export const PurchaseBox = ({
  workspaceId,
  purchase,
  children,
}: {
  workspaceId: string
  purchase: PurchaseView
  // The buttons that pay and change it.
  children: ReactNode
}) => {
  const { id, plan, isFor, state, price, paid, left, part, shares } = purchase

  return (
    <LookMoneyPanel
      title="Purchase"
      part={part}
      shares={shares && shareParts(shares)}
      words={shares && shareWords(shares)}
      label="Left to pay"
      amount={left}
      state={
        <span className="status-chip w-fit" data-open>
          {closingFeeStateNames[state]}
        </span>
      }
      figures={[
        { label: "Paid", value: paid },
        { label: "Price", value: price },
      ]}
      facts={
        <LookDetails>
          <LookDetail label="For">{isFor}</LookDetail>
          <LookDetail label="Unlocks">
            The plan starts on the day everything is paid
          </LookDetail>
        </LookDetails>
      }
    >
      {children}
      {purchase.mayCancel && (
        <CancelPurchase
          workspaceId={workspaceId}
          purchaseId={id}
          plan={plan}
          payers={purchase.mayCancel.payers}
          paid={purchase.mayCancel.paid}
        />
      )}
    </LookMoneyPanel>
  )
}
