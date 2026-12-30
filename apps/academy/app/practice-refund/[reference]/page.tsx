import type { Metadata } from "next"

import { PracticeRefundButtons } from "@/components/closing-fee/practice-buttons"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookPanel } from "@/components/look/panel"
import { moneyText } from "@/lib/closing-payment"
import { myContext, orNotFound } from "@/lib/projects"
import { readPracticeRefund } from "@/server/refunds/practise-refund"

export const metadata: Metadata = { title: "Practice refund" }

// Stands in for what Paystack does with a refund, on a developer's computer and in tests,
// for finance staff. No money moves. Everywhere else it says "Page not found".
export default async function Page({
  params,
}: {
  params: Promise<{ reference: string }>
}) {
  const { reference } = await params

  const { amount, currency, payer, ownerKind, ownerName } = await orNotFound(
    readPracticeRefund({ ctx: await myContext(), input: { reference } })
  )

  return (
    <main className="look-counter">
      <LookPanel step={3} className="look-counter-panel">
        <h1>Practice refund</h1>
        <dl className="look-money-figure">
          <dt>Amount</dt>
          <dd>{moneyText(amount, currency!)}</dd>
        </dl>
        <LookDetails>
          <LookDetail label={ownerKind === "project" ? "Project" : "Workspace"}>
            {ownerName}
          </LookDetail>
          <LookDetail label="To">{payer}</LookDetail>
          <LookDetail label="Reference">{reference}</LookDetail>
        </LookDetails>
        <PracticeRefundButtons reference={reference} />
      </LookPanel>
    </main>
  )
}
