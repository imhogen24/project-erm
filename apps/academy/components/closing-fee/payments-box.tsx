import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { LookUnder } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import type { ChargeRow } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"

// The money that arrived for a project or a workspace, the newest first. Only the plans of
// a workspace differ in what they are for.
export function PaymentsBox({ payments }: { payments: ChargeRow[] }) {
  const hasFor = payments.some(({ isFor }) => isFor !== undefined)

  return (
    <LookPart title="Payments" count={payments.length || undefined}>
      {payments.length === 0 ? (
        <EmptyState
          size="inline"
          className="px-2 py-3"
          title="No payments yet"
        />
      ) : (
        <LookList
          label="Payments"
          columns={[
            "Paid by",
            ...(hasFor ? ["For"] : []),
            "With",
            "Reference",
            "Date",
            "Amount",
          ]}
          widths={`minmax(9rem, 1fr) ${hasFor ? "minmax(8rem, 0.8fr) " : ""}max-content minmax(8rem, 1.2fr) max-content minmax(6rem, 1.2fr)`}
          room="large"
        >
          {payments.map((payment) => (
            <LookEntry key={payment.id}>
              <LookEntryName sign={<LookFace name={payment.paidBy} />}>
                {payment.paidBy}
              </LookEntryName>
              {hasFor && (
                <LookEntryFact isNone={payment.isFor === undefined}>
                  {payment.isFor}
                </LookEntryFact>
              )}
              <LookEntryFact className="whitespace-nowrap">
                {payment.method}
              </LookEntryFact>
              <LookEntryFact isLong className="max-w-full">
                {payment.reference}
              </LookEntryFact>
              <LookEntryFact className="whitespace-nowrap tabular-nums">
                {shownDay(dayOf(payment.paidAt))}
              </LookEntryFact>
              <LookEntryState>
                <span className="look-sum">{payment.amount}</span>
                {payment.refunds.map((refund, place) => (
                  <LookUnder key={place}>{refund}</LookUnder>
                ))}
                {payment.tooMuch && <LookUnder>{payment.tooMuch}</LookUnder>}
              </LookEntryState>
            </LookEntry>
          ))}
        </LookList>
      )}
    </LookPart>
  )
}
