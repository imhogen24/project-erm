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

// The money that arrived for a project or a workspace, the newest first. Only the plans of
// a workspace differ in what they are for.
export function PaymentsBox({ payments }: { payments: ChargeRow[] }) {
  const hasFor = payments.some(({ isFor }) => isFor !== undefined)

  return (
    <TableBox title="Payments">
      {payments.length === 0 ? (
        <EmptyState size="inline" title="No payments yet" />
      ) : (
        <DataTable
          label="Payments"
          columns={[
            "Date",
            "Paid by",
            ...(hasFor ? ["For"] : []),
            "With",
            "Amount",
            "Reference",
          ]}
          widths={widthsOf([
            "short",
            "text",
            ...(hasFor ? (["text"] as const) : []),
            "short",
            "text",
            "long",
          ])}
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
              {hasFor && (
                <DataCell label="For">
                  <Line>{payment.isFor ?? "-"}</Line>
                </DataCell>
              )}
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
