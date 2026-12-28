import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { CancelPurchase } from "@/components/plan/cancel-purchase"
import { Line } from "@/components/table-line"
import { closingFeeStateNames } from "@/lib/closing-payment"
import type { PurchaseView } from "@/lib/plan-page"

// The purchase that was started and is not settled, and how much of it is paid.
export const PurchaseBox = ({
  workspaceId,
  purchase: { id, plan, isFor, state, price, paid, left, mayCancel },
}: {
  workspaceId: string
  purchase: PurchaseView
}) => (
  <TableBox title="Purchase">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/20 px-4 py-2.5">
      <span className="status-chip w-fit" data-open>
        {closingFeeStateNames[state]}
      </span>
      {mayCancel && (
        <CancelPurchase
          workspaceId={workspaceId}
          purchaseId={id}
          plan={plan}
          payers={mayCancel.payers}
          paid={mayCancel.paid}
        />
      )}
    </div>
    <FieldGrid>
      <FieldItem label="For">
        <Line>{isFor}</Line>
      </FieldItem>
      <FieldItem label="Price">
        <Line>{price}</Line>
      </FieldItem>
      <FieldItem label="Paid">
        <Line>{paid}</Line>
      </FieldItem>
      <FieldItem label="Left to pay">
        <Line>{left}</Line>
      </FieldItem>
      <FieldItem label="Unlocks">
        <Line>The plan starts on the day everything is paid</Line>
      </FieldItem>
    </FieldGrid>
  </TableBox>
)
