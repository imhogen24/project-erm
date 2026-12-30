import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { AwaitPayment } from "@/components/closing-fee/await-payment"
import { ChoosePayment } from "@/components/closing-fee/choose-payment"
import { FEE_STATE_ID } from "@/components/closing-fee/fee-state-id"
import { PayFee, StartPayment } from "@/components/closing-fee/pay-buttons"
import { PaymentsBox } from "@/components/closing-fee/payments-box"
import {
  shareParts,
  SharesBox,
  shareWords,
} from "@/components/closing-fee/shares-box"
import { UsePaidDesign } from "@/components/closing-fee/use-paid-design"
import { UseVoucher } from "@/components/closing-fee/use-voucher"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookMoneyPanel } from "@/components/look/money-panel"
import { LookRead } from "@/components/look/read"
import { LookMoneyWaiting } from "@/components/look/money-waiting"
import { LookPart } from "@/components/look/part"
import { LookBar } from "@/components/look/waiting"
import { checkChargeAction, payFeeAction } from "@/lib/closing-fee-actions"
import { closingFeeMessages, closingFeeStateNames } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"
import { closingFeePath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext } from "@/lib/projects"
import {
  closingFeeLinkOf,
  readClosingFee,
  type ClosingFeeView,
} from "@/server/closing-fee/read-closing-fee"

function Buttons({
  projectId,
  fee,
}: {
  projectId: string
  fee: ClosingFeeView
}) {
  // Without a question there is only one answer.
  const asks =
    fee.questions?.bought || fee.questions?.students ? fee.questions : undefined

  return (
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
      {/* Always there, as it holds the message of a payment that was refused. */}
      <PayFee
        pay={payFeeAction.bind(null, projectId)}
        path={closingFeePath(projectId)}
        share={fee.mayPay ? fee.own : undefined}
        left={fee.mayPay ? fee.left : undefined}
        quiet={fee.mayUseDesign}
      />
      {fee.mayChange && asks && (
        <ChoosePayment
          key="change"
          projectId={projectId}
          questions={asks}
          chosen={fee.mayChange}
        />
      )}
      {fee.mayUseVoucher && <UseVoucher projectId={projectId} />}
    </>
  )
}

// What is owed in large, or once nothing is, what settled it.
function Fee({ projectId, fee }: { projectId: string; fee: ClosingFeeView }) {
  const buttons = <Buttons projectId={projectId} fee={fee} />

  if (fee.freeOf) {
    return (
      <LookPart title="Fee">
        <p className="look-part-words">{fee.freeOf}</p>
        {buttons}
      </LookPart>
    )
  }

  const isPaid = fee.state === "paid"

  const facts = (
    <LookDetails>
      <LookDetail label="For">{fee.isFor}</LookDetail>
      {fee.paidWith && (
        <LookDetail label="Paid with">{fee.paidWith}</LookDetail>
      )}
      {fee.refunded && <LookDetail label="Refunded">{fee.refunded}</LookDetail>}
      {fee.settledAt && (
        <LookDetail label="Settled">
          {shownDay(dayOf(fee.settledAt))}
        </LookDetail>
      )}
      <LookDetail label="Unlocks">
        Final approval, clean thesis, portfolio sharing
      </LookDetail>
    </LookDetails>
  )

  // Paid by a voucher or another project: this team has no sums.
  if (fee.isCovered) {
    return (
      <LookPart title="Fee">
        {facts}
        {buttons}
      </LookPart>
    )
  }

  const paid = { label: "Paid", value: fee.paid }
  const left = { label: "Left to pay", value: fee.left }
  const [first, second] = isPaid ? [paid, left] : [left, paid]

  return (
    <LookMoneyPanel
      title="Fee"
      part={fee.part}
      shares={fee.shares && shareParts(fee.shares)}
      words={fee.shares && shareWords(fee.shares)}
      label={first!.label}
      amount={first!.value}
      figures={[second!, { label: "Fee", value: fee.fee }]}
      facts={facts}
    >
      {buttons}
    </LookMoneyPanel>
  )
}

async function ClosingFee({
  projectId,
  reference,
}: {
  projectId: string
  reference: string | undefined
}) {
  const fee = await readClosingFee({
    ctx: await myContext(),
    input: { projectId, reference },
  })

  return (
    <PageSheet
      above={<ToOverview projectId={projectId} />}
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
    >
      <div className="look-parts">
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
        <Fee projectId={projectId} fee={fee} />
        {fee.shares && <SharesBox shares={fee.shares} />}
        {fee.payments && <PaymentsBox payments={fee.payments} />}
      </div>
    </PageSheet>
  )
}

const ToOverview = ({ projectId }: { projectId: string }) => (
  <BackLink href={projectPath(projectId)} className="xl:hidden">
    Overview
  </BackLink>
)

// What a team pays once to close its project on Academy Free: how much, what is left,
// and who paid. The leader starts the payment, and then any student pays, or each their
// share. A design project may use what its research project paid, and the leader the voucher
// of their department. Someone who comes back from the payment page reads here how it went.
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

  // Whether the page is there for this person comes first, so that "Page not found" is
  // sent as one.
  if (!(await closingFeeLinkOf(await myContext(), opened)).isThere) {
    notFound()
  }

  return (
    <AppFrame project={opened} current={closingFeePath(projectId)}>
      <LookRead
        waiting={
          <PageSheet
            above={<ToOverview projectId={projectId} />}
            title="Closing fee"
            below={<LookBar className="h-6 w-16" />}
          >
            <LookMoneyWaiting />
          </PageSheet>
        }
      >
        <ClosingFee
          projectId={projectId}
          reference={[charge ?? []].flat()[0]}
        />
      </LookRead>
    </AppFrame>
  )
}
