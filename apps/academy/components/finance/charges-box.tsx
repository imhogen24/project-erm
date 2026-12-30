import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { LookUnder } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryAction,
  LookEntryFact,
  LookEntryName,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import {
  FailedRefundButtons,
  RefundCharge,
} from "@/components/finance/refund-dialogs"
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
        <span className="look-sum">{refund.amount}</span>
        <span
          className="status-chip w-fit whitespace-nowrap"
          data-open={refund.mayRetry}
        >
          {refundStateNames[refund.state]}
        </span>
      </span>
      <LookUnder>
        {[shownDay(dayOf(refund.at)), refund.byHand].filter(Boolean).join(", ")}
      </LookUnder>
      {refund.practiceReference && (
        <Link
          href={practiceRefundPath(refund.practiceReference)}
          className="look-text-link w-fit"
        >
          Practice refund
        </Link>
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
    <LookPart title="Charges" count={charges.length || undefined}>
      {charges.length === 0 ? (
        <EmptyState
          size="inline"
          className="px-2 py-3"
          title="No money arrived yet"
        />
      ) : (
        <LookList
          label="Charges"
          room="large"
          hasHeads
          columns={[
            "Paid by",
            "Date",
            "With",
            "Amount",
            "Counted",
            "Paid too much",
            "Reference",
            "Refund",
          ]}
          widths="minmax(11rem, 1.2fr) max-content max-content max-content max-content max-content minmax(6rem, 1fr) minmax(max-content, 9rem)"
        >
          {charges.map((charge) => (
            <LookEntry key={charge.id} className="@max-4xl:pb-4">
              <LookEntryName
                sign={<LookFace name={charge.payer.name} />}
                under={charge.payer.email}
              >
                {charge.payer.name}
              </LookEntryName>
              <LookEntryFact className={NUMBER}>
                {shownDay(dayOf(charge.paidAt))}
              </LookEntryFact>
              <LookEntryFact className={NUMBER}>{charge.method}</LookEntryFact>
              <LookEntryFact label="Amount" isStrong className={NUMBER}>
                {charge.amount}
              </LookEntryFact>
              <LookEntryFact label="Counted" className={NUMBER}>
                {charge.counted}
              </LookEntryFact>
              <LookEntryFact
                label="Paid too much"
                isStrong
                isNone={charge.tooMuch === "-"}
                className={NUMBER}
              >
                {charge.tooMuch}
              </LookEntryFact>
              <LookEntryFact label="Reference" isLong>
                {charge.reference}
              </LookEntryFact>
              <LookEntryAction>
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
                </div>
              </LookEntryAction>
            </LookEntry>
          ))}
        </LookList>
      )}
    </LookPart>
  )
}

const NUMBER = "whitespace-nowrap tabular-nums"
