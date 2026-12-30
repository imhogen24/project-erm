import Link from "next/link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { PaymentFilters } from "@/components/finance/payment-filters"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import { LookRead } from "@/components/look/read"
import { LookRowsWaiting } from "@/components/look/waiting"
import { ClearSearch } from "@/components/vouchers/clear-search"
import {
  financeStateNames,
  paymentPath,
  PAYMENTS_PATH,
  paymentsQuery,
  type PaymentsQuery,
} from "@/lib/finance-payments"
import { myContext, orNotFound } from "@/lib/projects"
import { listPayments } from "@/server/refunds/read-payments"
import { requireFinance } from "@/server/vouchers/read-vouchers"

async function Payments({ query }: { query: PaymentsQuery }) {
  const payments = await listPayments({ ctx: await myContext(), input: query })

  const isNarrowed =
    query.search !== "" || query.state !== "all" || query.forWhat !== "all"

  return (
    <LookPart title="Payments" count={payments.length || undefined}>
      {payments.length === 0 ? (
        <EmptyState
          size="inline"
          className="flex-wrap px-2 py-3"
          drawing={isNarrowed ? "bracket" : "flange"}
          title={isNarrowed ? "No payment matches" : "No payments yet"}
          action={isNarrowed ? <ClearSearch /> : undefined}
        />
      ) : (
        <LookList
          label="Payments"
          room="large"
          hasHeads
          columns={[
            "Project",
            "Bought",
            "Paid with",
            "Fee",
            "Received",
            "To refund",
            "State",
          ]}
          widths="minmax(12rem, 1.6fr) minmax(8rem, 1fr) minmax(5rem, 0.6fr) max-content max-content max-content 6rem"
        >
          {payments.map((payment) => {
            const id = payment.projectId ?? payment.workspaceId!

            return (
              <LookEntry key={id} opens>
                <LookEntryName under={payment.requestId}>
                  <Link href={paymentPath(id)} className="stretched-link">
                    {payment.title}
                  </Link>
                </LookEntryName>
                <LookEntryFact>{payment.bought}</LookEntryFact>
                <LookEntryFact label="Paid with">
                  {payment.paidWith}
                </LookEntryFact>
                <LookEntryFact label="Fee" className={AMOUNT}>
                  {payment.fee}
                </LookEntryFact>
                <LookEntryFact label="Received" isStrong className={AMOUNT}>
                  {payment.received}
                </LookEntryFact>
                <LookEntryFact
                  label="To refund"
                  isStrong
                  isNone={!payment.toRefund}
                  className={AMOUNT}
                >
                  {payment.toRefund}
                </LookEntryFact>
                <LookEntryState>
                  <span className="status-chip w-fit whitespace-nowrap">
                    {financeStateNames[payment.state]}
                  </span>
                </LookEntryState>
              </LookEntry>
            )
          })}
        </LookList>
      )}
    </LookPart>
  )
}

const AMOUNT = "whitespace-nowrap tabular-nums"

// Every project or workspace with a payment, for IMHOGEN's finance staff. Anyone else
// gets the 404, which is why that is asked before anything is sent.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[]
    state?: string | string[]
    for?: string | string[]
  }>
}) {
  const query = paymentsQuery(await searchParams)
  const { database, actor } = await myContext()

  await orNotFound(requireFinance(database, actor))

  return (
    <AppFrame current={PAYMENTS_PATH}>
      <PageSheet title="Payments" toolbar={<PaymentFilters query={query} />}>
        <LookRead
          waiting={<LookRowsWaiting title="Payments" rows={8} hasUnder />}
        >
          <Payments query={query} />
        </LookRead>
      </PageSheet>
    </AppFrame>
  )
}
