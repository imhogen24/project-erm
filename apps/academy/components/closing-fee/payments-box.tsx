import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock, LookNothing } from "@/components/look/block"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"

import type { ChargeRow } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"

// The money that arrived for a project or a workspace, the newest first. Only the plans of
// a workspace differ in what they are for.
export function PaymentsBox({ payments }: { payments: ChargeRow[] }) {
  const hasFor = payments.some(({ isFor }) => isFor !== undefined)

  return (
    <LookBlock title="Payments" count={payments.length || undefined}>
      {payments.length === 0 ? (
        <LookNothing title="No payments yet" />
      ) : (
        <LookList
          label="Payments"
          columns={{
            name: "Paid by",
            facts: [...(hasFor ? ["For"] : []), "With", "Reference", "Date"],
            state: "Amount",
          }}
          template={`minmax(9rem, 1fr) ${hasFor ? "minmax(8rem, 0.8fr) " : ""}max-content minmax(8rem, 1.2fr) max-content minmax(6rem, 1.2fr)`}
        >
          {payments.map((payment) => (
            <LookListRow
              key={payment.id}
              name={
                <LookListName
                  label="Paid by"
                  lead={<LookFace name={payment.paidBy} size="large" />}
                >
                  <span className="look-list-title">{payment.paidBy}</span>
                </LookListName>
              }
              state={
                <LookListState label="Amount">
                  <span className="look-sum">{payment.amount}</span>
                  {payment.refunds.map((refund, place) => (
                    <span key={place}>{refund}</span>
                  ))}
                  {payment.tooMuch && <span>{payment.tooMuch}</span>}
                </LookListState>
              }
              facts={
                <>
                  {hasFor && (
                    <LookListFact label="For">{payment.isFor}</LookListFact>
                  )}
                  <LookListFact label="With">
                    <span className="whitespace-nowrap">{payment.method}</span>
                  </LookListFact>
                  <LookListFact label="Reference">
                    <span className="[overflow-wrap:anywhere]">
                      {payment.reference}
                    </span>
                  </LookListFact>
                  <LookListFact label="Date">
                    <span className="whitespace-nowrap tabular-nums">
                      {shownDay(dayOf(payment.paidAt))}
                    </span>
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
