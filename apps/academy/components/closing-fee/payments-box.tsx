import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import type { ChargeRow } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"

// The money that arrived for a project, the newest first.
export function PaymentsBox({ payments }: { payments: ChargeRow[] }) {
  return (
    <TableBox title="Payments">
      {payments.length === 0 ? (
        <EmptyState size="inline" title="No payments yet" />
      ) : (
        <DataTable
          label="Payments"
          columns={["Date", "Paid by", "With", "Amount", "Reference"]}
          widths={widthsOf(["short", "text", "short", "text", "long"])}
        >
          {payments.map((payment) => (
            <DataRow key={payment.id}>
              <DataCell label="Date">
                <span className="whitespace-nowrap">
                  {shownDay(dayOf(payment.paidAt))}
                </span>
              </DataCell>
              <DataCell label="Paid by">
                <Line typed>{payment.paidBy}</Line>
              </DataCell>
              <DataCell label="With">
                <span className="whitespace-nowrap">{payment.method}</span>
              </DataCell>
              <DataCell label="Amount">
                <span className="whitespace-nowrap">{payment.amount}</span>
                {payment.refunds.map((refund, place) => (
                  <Line key={place} quiet>
                    {refund}
                  </Line>
                ))}
                {payment.tooMuch && <Line quiet>{payment.tooMuch}</Line>}
              </DataCell>
              <DataCell label="Reference">
                <Line typed>{payment.reference}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
