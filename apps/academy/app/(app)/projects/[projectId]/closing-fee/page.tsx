import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { AppFrame } from "@/components/app-frame"
import { AwaitPayment } from "@/components/closing-fee/await-payment"
import { PaymentsBox } from "@/components/closing-fee/payments-box"
import { PayFee, StartPayment } from "@/components/closing-fee/pay-buttons"
import { Line } from "@/components/table-line"
import { closingFeeMessages, closingFeeStateNames } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"
import { closingFeePath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"

// What a team pays once to close its project on Academy Free: how much, what is left,
// and who paid. The leader starts the payment, and then any student pays. Someone who
// comes back from the payment page reads here how it went.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ charge?: string | string[] }>
}) {
  const { projectId } = await params
  const { charge } = await searchParams
  const opened = await enterProject(projectId)
  const reference = [charge ?? []].flat()[0]

  const fee = await orNotFound(
    readClosingFee({ ctx: await myContext(), input: { projectId, reference } })
  )

  return (
    <AppFrame project={opened} current={closingFeePath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Closing fee"
        below={
          <span
            className="status-chip w-fit"
            data-open={fee.state === "not_paid" || fee.state === "part_paid"}
          >
            {closingFeeStateNames[fee.state]}
          </span>
        }
        actions={
          <>
            {fee.mayStart && (
              <StartPayment projectId={projectId} fee={fee.fee} />
            )}
            {/* Always there, as it holds the message of a payment that was refused. */}
            <PayFee
              projectId={projectId}
              left={fee.mayPay ? fee.left : undefined}
            />
          </>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          {fee.lastTry === "not_through" && (
            <p
              role="alert"
              data-tone="error"
              className="note-panel text-sm font-medium"
            >
              {closingFeeMessages.notThrough}
            </p>
          )}
          {fee.lastTry === "waiting" && reference && (
            <AwaitPayment projectId={projectId} reference={reference} />
          )}
          <TableBox title="Fee">
            {fee.freeOf ? (
              <p className="p-4">{fee.freeOf}</p>
            ) : (
              <FieldGrid>
                <FieldItem label="For">
                  <Line>{fee.isFor}</Line>
                </FieldItem>
                <FieldItem label="Fee">
                  <Line>{fee.fee}</Line>
                </FieldItem>
                <FieldItem label="Paid">
                  <Line>{fee.paid}</Line>
                </FieldItem>
                <FieldItem label="Left to pay">
                  <Line>{fee.left}</Line>
                </FieldItem>
                {fee.settledAt && (
                  <FieldItem label="Settled">
                    <Line>{shownDay(dayOf(fee.settledAt))}</Line>
                  </FieldItem>
                )}
                <FieldItem label="Unlocks">
                  <Line>Final approval, clean thesis, portfolio sharing</Line>
                </FieldItem>
              </FieldGrid>
            )}
          </TableBox>
          {fee.payments && <PaymentsBox payments={fee.payments} />}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
