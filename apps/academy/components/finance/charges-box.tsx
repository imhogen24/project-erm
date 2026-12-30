import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { LookBlock, LookNothing } from "@/components/look/block"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListPair,
  LookListRow,
} from "@/components/look/list"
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
      <span>
        {[shownDay(dayOf(refund.at)), refund.byHand].filter(Boolean).join(", ")}
      </span>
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
    <LookBlock title="Charges" count={charges.length || undefined}>
      {charges.length === 0 ? (
        <LookNothing title="No money arrived yet" />
      ) : (
        <LookList
          label="Charges"
          columns={{
            name: "Paid by",
            facts: [
              "Date",
              "With",
              "Amount",
              "Counted",
              "Paid too much",
              "Reference",
            ],
            action: "Refund",
          }}
          template="minmax(9rem, 1.2fr) max-content max-content minmax(8rem, 1fr) minmax(max-content, 9rem)"
        >
          {charges.map((charge) => (
            <LookListRow
              key={charge.id}
              name={
                <LookListName
                  label="Paid by"
                  lead={<LookFace name={charge.payer.name} size="large" />}
                >
                  <span className="look-list-title">{charge.payer.name}</span>
                  <span className="[overflow-wrap:anywhere]">
                    {charge.payer.email}
                  </span>
                </LookListName>
              }
              facts={
                <>
                  <LookListPair>
                    <LookListFact label="Date">
                      <span className={NUMBER}>
                        {shownDay(dayOf(charge.paidAt))}
                      </span>
                    </LookListFact>
                    <LookListFact label="With">
                      <span className={NUMBER}>{charge.method}</span>
                    </LookListFact>
                  </LookListPair>
                  <LookListPair>
                    <LookListFact label="Amount" says>
                      <span className={`text-foreground ${NUMBER}`}>
                        {charge.amount}
                      </span>
                    </LookListFact>
                    <LookListFact label="Counted" says>
                      <span className={NUMBER}>{charge.counted}</span>
                    </LookListFact>
                  </LookListPair>
                  <LookListPair>
                    <LookListFact label="Paid too much" says>
                      {charge.tooMuch !== "-" && (
                        <span className={`text-foreground ${NUMBER}`}>
                          {charge.tooMuch}
                        </span>
                      )}
                    </LookListFact>
                    <LookListFact label="Reference" says>
                      <span className="[overflow-wrap:anywhere]">
                        {charge.reference}
                      </span>
                    </LookListFact>
                  </LookListPair>
                </>
              }
              action={
                <LookListAction label="Refund">
                  {(charge.refunds.length > 0 ||
                    (charge.mayRefund && mayChange)) && (
                    // Takes the focus once one of its buttons is gone.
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
                  )}
                </LookListAction>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

const NUMBER = "whitespace-nowrap tabular-nums"
