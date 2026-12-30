import Link from "next/link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { wordOf } from "@/lib/states"
import { StateRing } from "@/components/look/state"
import { AppFrame } from "@/components/app-frame"
import { PaymentFilters } from "@/components/finance/payment-filters"
import { LookBlock } from "@/components/look/block"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import { ClearSearch } from "@/components/vouchers/clear-search"
import {
  paymentPath,
  PAYMENTS_PATH,
  paymentsQuery,
  type PaymentsQuery,
} from "@/lib/finance-payments"
import { myContext, orNotFound } from "@/lib/projects"
import { listPayments } from "@/server/refunds/read-payments"
import { requireFinance } from "@/server/vouchers/read-vouchers"

async function readPayments(query: PaymentsQuery) {
  const payments = await listPayments({ ctx: await myContext(), input: query })

  const isNarrowed =
    query.search !== "" || query.state !== "all" || query.forWhat !== "all"

  return (
    <LookBlock title="Payments" count={payments.length || undefined}>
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
          hasHead
          columns={{
            name: "Project",
            facts: ["Bought", "Paid with", "Fee", "Received", "To refund"],
            state: "State",
          }}
          template="minmax(10rem, 1.6fr) minmax(7rem, 1fr) minmax(4.5rem, 0.6fr) max-content max-content max-content 6rem"
          className="look-list-signs"
        >
          {payments.map((payment) => {
            const id = payment.projectId ?? payment.workspaceId!

            return (
              <LookListRow
                key={id}
                opens
                name={
                  <LookListName
                    label="Project"
                    lead={<StateRing kind="payment" is={payment.state} />}
                  >
                    <Link
                      href={paymentPath(id)}
                      className="look-list-title stretched-link"
                    >
                      {payment.title}
                    </Link>
                    <span>{payment.requestId}</span>
                  </LookListName>
                }
                state={
                  <LookListState label="State">
                    <span>{wordOf("payment", payment.state)}</span>
                  </LookListState>
                }
                facts={
                  <>
                    <LookListFact label="Bought">{payment.bought}</LookListFact>
                    <LookListFact label="Paid with" says>
                      {payment.paidWith}
                    </LookListFact>
                    <LookListFact label="Fee" says>
                      <span className={AMOUNT}>{payment.fee}</span>
                    </LookListFact>
                    <LookListFact label="Received" says>
                      <span className={`look-ink-full ${AMOUNT}`}>
                        {payment.received}
                      </span>
                    </LookListFact>
                    <LookListFact label="To refund" says>
                      {payment.toRefund && (
                        <span className={`look-ink-full ${AMOUNT}`}>
                          {payment.toRefund}
                        </span>
                      )}
                    </LookListFact>
                  </>
                }
              />
            )
          })}
        </LookList>
      )}
    </LookBlock>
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
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={8} />
              </LookLoading>
            }
            read={() => readPayments(query)}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
