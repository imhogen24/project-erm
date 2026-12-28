import type { Metadata } from "next"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { PracticeRefundButtons } from "@/components/closing-fee/practice-buttons"
import { Line } from "@/components/table-line"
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
    <div className="drafting-grid min-h-svh py-[var(--inset)]">
      <main className="table-home">
        <PageSheet
          title="Practice refund"
          actions={<PracticeRefundButtons reference={reference} />}
        >
          <TableBox title="Refund">
            <FieldGrid>
              <FieldItem
                label={ownerKind === "project" ? "Project" : "Workspace"}
              >
                <Line typed>{ownerName}</Line>
              </FieldItem>
              <FieldItem label="To">
                <Line typed>{payer}</Line>
              </FieldItem>
              <FieldItem label="Amount">
                <Line>{moneyText(amount, currency!)}</Line>
              </FieldItem>
              <FieldItem label="Reference" wide>
                <Line typed>{reference}</Line>
              </FieldItem>
            </FieldGrid>
          </TableBox>
        </PageSheet>
      </main>
    </div>
  )
}
