import type { Metadata } from "next"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { PracticeButtons } from "@/components/closing-fee/practice-buttons"
import { Line } from "@/components/table-line"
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
    <div className="drafting-grid min-h-svh py-[var(--inset)]">
      <main className="table-home">
        <PageSheet
          title="Practice payment"
          actions={<PracticeButtons reference={reference} />}
        >
          <TableBox title="Payment">
            <FieldGrid>
              <FieldItem label={projectName === null ? "Workspace" : "Project"}>
                <Line typed>{projectName ?? workspaceName}</Line>
              </FieldItem>
              <FieldItem label="Amount">
                <Line>{pesewasText(amount)}</Line>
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
