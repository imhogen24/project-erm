import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { PaymentFilters } from "@/components/finance/payment-filters"
import { Line } from "@/components/table-line"
import { ClearSearch } from "@/components/vouchers/clear-search"
import {
  financeStateNames,
  paymentPath,
  PAYMENTS_PATH,
  paymentsQuery,
} from "@/lib/finance-payments"
import { myContext, orNotFound } from "@/lib/projects"
import { listPayments } from "@/server/refunds/read-payments"

// Every project with a payment of its closing fee, for IMHOGEN's finance staff. Anyone
// else gets the 404.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; state?: string | string[] }>
}) {
  const query = paymentsQuery(await searchParams)

  const payments = await orNotFound(
    listPayments({ ctx: await myContext(), input: query })
  )

  const isNarrowed = query.search !== "" || query.state !== "all"

  return (
    <AppFrame current={PAYMENTS_PATH}>
      <PageSheet title="Payments" toolbar={<PaymentFilters query={query} />}>
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Closing fees">
            {payments.length === 0 ? (
              <EmptyState
                size="inline"
                className="p-4"
                drawing={isNarrowed ? "bracket" : "flange"}
                title={isNarrowed ? "No payment matches" : "No payments yet"}
                action={isNarrowed ? <ClearSearch /> : undefined}
              />
            ) : (
              <DataTable
                label="Closing fees"
                columns={[
                  "Project",
                  "Bought",
                  "Paid with",
                  "Fee",
                  "Received",
                  "To refund",
                  "State",
                ]}
                widths={widthsOf([
                  "long",
                  "text",
                  "standard",
                  "short",
                  "short",
                  "short",
                  "short",
                ])}
              >
                {payments.map((payment) => (
                  <DataRow
                    key={payment.projectId}
                    className="link-tile relative"
                  >
                    <DataCell label="Project">
                      <Link
                        href={paymentPath(payment.projectId)}
                        className="stretched-link font-medium [overflow-wrap:anywhere]"
                      >
                        {payment.title}
                      </Link>
                      <Line quiet>{payment.requestId}</Line>
                    </DataCell>
                    <DataCell label="Bought">
                      <Line>{payment.bought}</Line>
                    </DataCell>
                    <DataCell label="Paid with">
                      <Line>{payment.paidWith}</Line>
                    </DataCell>
                    <DataCell label="Fee">
                      <span className="whitespace-nowrap">{payment.fee}</span>
                    </DataCell>
                    <DataCell label="Received">
                      <span className="whitespace-nowrap">
                        {payment.received}
                      </span>
                    </DataCell>
                    <DataCell label="To refund">
                      <span className="whitespace-nowrap">
                        {payment.toRefund ?? "-"}
                      </span>
                    </DataCell>
                    <DataCell label="State">
                      <span className="status-chip w-fit whitespace-nowrap">
                        {financeStateNames[payment.state]}
                      </span>
                    </DataCell>
                  </DataRow>
                ))}
              </DataTable>
            )}
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
