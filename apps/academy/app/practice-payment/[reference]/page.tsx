import type { Metadata } from "next"

import { PracticeButtons } from "@/components/closing-fee/practice-buttons"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookPanel } from "@/components/look/panel"
import { pesewasText } from "@/lib/closing-payment"
import { myContext, orNotFound } from "@/lib/projects"
import { readPractice } from "@/server/closing-fee/practise"

export const metadata: Metadata = { title: "Practice payment" }

// Stands in for Paystack's page on a developer's computer and in tests. No money moves.
// Everywhere else it says "Page not found".
export default async function Page({
  params,
}: {
  params: Promise<{ reference: string }>
}) {
  const { reference } = await params

  const { amount, projectName, workspaceName } = await orNotFound(
    readPractice({ ctx: await myContext(), input: { reference } })
  )

  return (
    <main className="look-counter">
      <LookPanel step={3} className="look-counter-panel">
        <h1>Practice payment</h1>
        <dl className="look-money-figure">
          <dt>Amount</dt>
          <dd>{pesewasText(amount)}</dd>
        </dl>
        <LookDetails>
          <LookDetail label={projectName === null ? "Workspace" : "Project"}>
            {projectName ?? workspaceName}
          </LookDetail>
          <LookDetail label="Reference">{reference}</LookDetail>
        </LookDetails>
        <PracticeButtons reference={reference} />
      </LookPanel>
    </main>
  )
}
