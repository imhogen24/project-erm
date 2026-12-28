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
import { ChoosePayment } from "@/components/closing-fee/choose-payment"
import { SharesBox } from "@/components/closing-fee/shares-box"
import { FEE_STATE_ID } from "@/components/closing-fee/fee-state-id"
import { UsePaidDesign } from "@/components/closing-fee/use-paid-design"
import { UseVoucher } from "@/components/closing-fee/use-voucher"
import { PayFee, StartPayment } from "@/components/closing-fee/pay-buttons"
import { Line } from "@/components/table-line"
import { checkChargeAction, payFeeAction } from "@/lib/closing-fee-actions"
import { closingFeeMessages, closingFeeStateNames } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"
import { closingFeePath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"

// What a team pays once to close its project on Academy Free: how much, what is left,
// and who paid. The leader starts the payment, and then any student pays, or each their
// share. A design project may use what its research project paid, and the leader the voucher of
// their department. Someone who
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

  // Without a question there is only one answer.
  const asks =
    fee.questions?.bought || fee.questions?.students ? fee.questions : undefined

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
            id={FEE_STATE_ID}
            tabIndex={-1}
            className="status-chip w-fit outline-none"
            data-open={fee.state !== "paid" && fee.state !== "nothing"}
          >
            {closingFeeStateNames[fee.state]}
          </span>
        }
        // Up to five buttons stand here.
        wrapsActions
        actions={
          <>
            {fee.mayUseDesign && <UsePaidDesign projectId={projectId} />}
            {fee.mayStart &&
              (asks ? (
                <ChoosePayment
                  key="start"
                  projectId={projectId}
                  questions={asks}
                  quiet={fee.mayUseDesign}
                />
              ) : (
                <StartPayment
                  projectId={projectId}
                  fee={fee.fee}
                  quiet={fee.mayUseDesign}
                />
              ))}
            {fee.mayChange && asks && (
              <ChoosePayment
                key="change"
                projectId={projectId}
                questions={asks}
                chosen={fee.mayChange}
              />
            )}
            {fee.mayUseVoucher && <UseVoucher projectId={projectId} />}
            {/* Always there, as it holds the message of a payment that was refused. */}
            <PayFee
              pay={payFeeAction.bind(null, projectId)}
              path={closingFeePath(projectId)}
              share={fee.mayPay ? fee.own : undefined}
              left={fee.mayPay ? fee.left : undefined}
              quiet={fee.mayUseDesign}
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
            <AwaitPayment
              check={checkChargeAction.bind(null, projectId, reference)}
            />
          )}
          {fee.paidDesign && (
            <p className="note-panel text-sm font-medium">{fee.paidDesign}</p>
          )}
          <TableBox title="Fee">
            {fee.freeOf ? (
              <p className="p-4">{fee.freeOf}</p>
            ) : (
              <FieldGrid>
                <FieldItem label="For">
                  <Line>{fee.isFor}</Line>
                </FieldItem>
                {!fee.isCovered && (
                  <>
                    <FieldItem label="Fee">
                      <Line>{fee.fee}</Line>
                    </FieldItem>
                    <FieldItem label="Paid">
                      <Line>{fee.paid}</Line>
                    </FieldItem>
                    <FieldItem label="Left to pay">
                      <Line>{fee.left}</Line>
                    </FieldItem>
                  </>
                )}
                {fee.paidWith && (
                  <FieldItem label="Paid with">
                    <Line>{fee.paidWith}</Line>
                  </FieldItem>
                )}
                {fee.refunded && (
                  <FieldItem label="Refunded">
                    <Line>{fee.refunded}</Line>
                  </FieldItem>
                )}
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
          {fee.shares && <SharesBox shares={fee.shares} />}
          {fee.payments && <PaymentsBox payments={fee.payments} />}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
