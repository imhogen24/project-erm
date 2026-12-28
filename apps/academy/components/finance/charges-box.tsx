import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import {
  FailedRefundButtons,
  RefundCharge,
} from "@/components/finance/refund-dialogs"
import { Line, LineLink } from "@/components/table-line"
import {
  refundsId,
  type ShownCharge,
  type ShownRefund,
} from "@/lib/finance-payments"
import { dayOf } from "@/lib/project-calendar"
import { practiceRefundPath } from "@/lib/project-paths"
import { refundStateNames } from "@/lib/refunds"

function Refund({
  refund,
  charge,
  mayChange,
}: {
  refund: ShownRefund
  charge: ShownCharge
  mayChange: boolean
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="whitespace-nowrap">{refund.amount}</span>
        <span
          className="status-chip w-fit whitespace-nowrap"
          data-open={refund.mayRetry}
        >
          {refundStateNames[refund.state]}
        </span>
      </span>
      <Line quiet typed>
        {[shownDay(dayOf(refund.at)), refund.byHand].filter(Boolean).join(", ")}
      </Line>
      {refund.practiceReference && (
        <LineLink href={practiceRefundPath(refund.practiceReference)}>
          Practice refund
        </LineLink>
      )}
      {refund.mayRetry && mayChange && (
        <span className="flex flex-col items-start gap-2 py-1">
          <FailedRefundButtons
            refundId={refund.id}
            chargeId={charge.id}
            amount={refund.amount}
            payer={charge.payer.name}
          />
        </span>
      )}
    </div>
  )
}

// The money that arrived for a project, the newest first, each with what went back.
// Someone on the project has no button.
export function ChargesBox({
  charges,
  mayChange,
}: {
  charges: ShownCharge[]
  mayChange: boolean
}) {
  return (
    <TableBox title="Charges">
      {charges.length === 0 ? (
        <EmptyState size="inline" title="No money arrived yet" />
      ) : (
        <DataTable
          label="Charges"
          keepsLast
          columns={[
            "Date",
            "Paid by",
            "With",
            "Amount",
            "Counted",
            "Paid too much",
            "Reference",
            "Refund",
          ]}
          widths={widthsOf([
            "short",
            "text",
            "short",
            "short",
            "short",
            "short",
            "text",
            "text",
          ])}
        >
          {charges.map((charge) => (
            <DataRow key={charge.id}>
              <DataCell label="Date">
                <span className="whitespace-nowrap">
                  {shownDay(dayOf(charge.paidAt))}
                </span>
              </DataCell>
              <DataCell label="Paid by">
                <Line typed className="@xl:min-w-52">
                  {charge.payer.name}
                </Line>
                <Line quiet typed>
                  {charge.payer.email}
                </Line>
              </DataCell>
              <DataCell label="With">
                <span className="whitespace-nowrap">{charge.method}</span>
              </DataCell>
              <DataCell label="Amount">
                <span className="whitespace-nowrap">{charge.amount}</span>
              </DataCell>
              <DataCell label="Counted">
                <span className="whitespace-nowrap">{charge.counted}</span>
              </DataCell>
              <DataCell label="Paid too much">
                <span className="whitespace-nowrap">{charge.tooMuch}</span>
              </DataCell>
              <DataCell label="Reference">
                <Line typed className="@xl:min-w-44">
                  {charge.reference}
                </Line>
              </DataCell>
              <DataCell label="Refund">
                {/* Takes the focus once one of its buttons is gone. */}
                <div
                  id={refundsId(charge.id)}
                  tabIndex={-1}
                  className="flex min-w-0 flex-col items-start gap-3 outline-none"
                >
                  {charge.refunds.map((refund) => (
                    <Refund
                      key={refund.id}
                      refund={refund}
                      charge={charge}
                      mayChange={mayChange}
                    />
                  ))}
                  {charge.mayRefund && mayChange && (
                    <RefundCharge
                      chargeId={charge.id}
                      amount={charge.mayRefund}
                      payer={charge.payer.name}
                      paidOn={shownDay(dayOf(charge.paidAt))}
                    />
                  )}
                  {charge.refunds.length === 0 &&
                    !(charge.mayRefund && mayChange) &&
                    "-"}
                </div>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
