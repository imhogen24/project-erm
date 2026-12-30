import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ChargesBox } from "@/components/finance/charges-box"
import { HistoryBox } from "@/components/finance/history-box"
import { RefundWhole } from "@/components/finance/refund-dialogs"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  financeStateNames,
  PAYMENT_STATE_ID,
  PAYMENTS_PATH,
  planPaymentTitle,
  type OpenedProjectPayment,
  type OpenedWorkspacePayment,
  type ShownPayment,
  type ShownPlanPayment,
} from "@/lib/finance-payments"
import { dayOf } from "@/lib/project-calendar"
import { myContext, orNotFound } from "@/lib/projects"
import { refundMessages } from "@/lib/refunds"
import { openPayment } from "@/server/refunds/read-payments"

const day = (time: Date) => shownDay(dayOf(time))

// What was asked, what arrived and what went back, read together.
const Sums = ({
  sums,
  asked,
}: {
  sums: Pick<ShownPayment, "received" | "onItsWay"> & { refunded?: string }
  asked: { label: string; amount: string }
}) => (
  <LookDetails className="look-figures mb-3.5">
    <LookDetail label={asked.label}>{asked.amount}</LookDetail>
    <LookDetail label="Received">{sums.received}</LookDetail>
    <LookDetail label="Refunded">
      {sums.refunded ?? "-"}
      {sums.onItsWay && <span>{sums.onItsWay} on its way</span>}
    </LookDetail>
  </LookDetails>
)

// What was bought and how it was paid for a project. `project` is only in the first box.
function PaymentBox({
  title,
  payment,
  project,
}: {
  title: string
  payment: ShownPayment
  project?: OpenedProjectPayment
}) {
  return (
    <LookBlock title={title}>
      <Sums sums={payment} asked={{ label: "Fee", amount: payment.fee }} />
      <LookDetails>
        {project && (
          <>
            <LookDetail label="Project">
              {project.title}
              <span className="text-muted-foreground">{project.requestId}</span>
            </LookDetail>
            <LookDetail label="Department or association">
              {project.group ?? "-"}
            </LookDetail>
            <LookDetail label="Leader">
              {project.leader?.name ?? "-"}
              {project.leader && (
                <span className="text-muted-foreground">
                  {project.leader.email}
                </span>
              )}
            </LookDetail>
          </>
        )}
        <LookDetail label="Bought">{payment.bought}</LookDetail>
        <LookDetail label="Paid with">{payment.paidWith}</LookDetail>
        <LookDetail label="Settled">
          {payment.settledAt ? day(payment.settledAt) : "-"}
          {payment.takenBackAt && (
            <span className="text-muted-foreground">
              Taken back {day(payment.takenBackAt)}
            </span>
          )}
        </LookDetail>
        {payment.linkedDesign !== undefined && (
          <LookDetail label="Linked design">
            {payment.linkedDesign ? (
              <>
                {payment.linkedDesign.title}
                <span className="text-muted-foreground">
                  {payment.linkedDesign.requestId}
                </span>
              </>
            ) : (
              "Not used yet"
            )}
          </LookDetail>
        )}
      </LookDetails>
    </LookBlock>
  )
}

function PlanPaymentBox({
  title,
  payment,
  workspace,
}: {
  title: string
  payment: ShownPlanPayment
  workspace?: OpenedWorkspacePayment
}) {
  return (
    <LookBlock title={title}>
      <Sums sums={payment} asked={{ label: "Price", amount: payment.price }} />
      <LookDetails>
        {workspace && (
          <>
            <LookDetail label="Workspace">{workspace.title}</LookDetail>
            <LookDetail label="Owner">
              {workspace.owner?.name ?? "-"}
              {workspace.owner && (
                <span className="text-muted-foreground">
                  {workspace.owner.email}
                </span>
              )}
            </LookDetail>
          </>
        )}
        <LookDetail label="Bought">{payment.bought}</LookDetail>
        <LookDetail label="Plan given">{payment.planGiven}</LookDetail>
        <LookDetail label="Plan before">{payment.planBefore}</LookDetail>
        <LookDetail label="Projects finished meanwhile">
          {payment.projectsFinished === null
            ? "-"
            : `${payment.projectsFinished}`}
        </LookDetail>
      </LookDetails>
    </LookBlock>
  )
}

const earlierTitle = ({ takenBackAt, endedAt }: ShownPayment) =>
  takenBackAt
    ? `Earlier payment, refunded ${day(takenBackAt)}`
    : `Earlier payment, ended ${endedAt ? day(endedAt) : "-"}`

// The closing fee of one project, or the plan purchases of one workspace, and everything
// that was done with the money, for IMHOGEN's finance staff. Anyone else gets the 404.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params

  const opened = await orNotFound(
    openPayment({ ctx: await myContext(), input: { projectId } })
  )

  const isWorkspace = "workspaceId" in opened

  return (
    <AppFrame current={PAYMENTS_PATH}>
      <PageSheet
        above={<BackLink href={PAYMENTS_PATH}>Payments</BackLink>}
        title={opened.title}
        below={
          <span
            id={PAYMENT_STATE_ID}
            tabIndex={-1}
            className="status-chip w-fit outline-none"
          >
            {financeStateNames[opened.state]}
          </span>
        }
        actions={opened.whole && <RefundWhole whole={opened.whole} />}
      >
        <div className="look-page">
          {opened.isOwn && (
            <p className="note-panel text-sm font-medium">
              {isWorkspace
                ? refundMessages.ownWorkspace
                : refundMessages.ownProject}
            </p>
          )}
          {isWorkspace ? (
            <>
              {opened.payments.map((each, place) => (
                <PlanPaymentBox
                  key={each.id}
                  title={planPaymentTitle(each, place)}
                  payment={each}
                  workspace={place === 0 ? opened : undefined}
                />
              ))}
              <ChargesBox charges={opened.charges} mayChange={!opened.isOwn} />
            </>
          ) : (
            <>
              <PaymentBox
                title="Payment"
                payment={opened.payments[0]!}
                project={opened}
              />
              <ChargesBox charges={opened.charges} mayChange={!opened.isOwn} />
              {opened.payments.slice(1).map((each) => (
                <PaymentBox
                  key={each.id}
                  title={earlierTitle(each)}
                  payment={each}
                />
              ))}
            </>
          )}
          <HistoryBox
            lines={opened.history.map(({ id, at, who, what }) => ({
              id,
              day: day(at),
              who,
              what,
            }))}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
