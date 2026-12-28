import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { ChargesBox } from "@/components/finance/charges-box"
import { RefundWhole } from "@/components/finance/refund-dialogs"
import { Line } from "@/components/table-line"
import {
  financeStateNames,
  PAYMENT_STATE_ID,
  PAYMENTS_PATH,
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
    <TableBox title={title}>
      <FieldGrid>
        {project && (
          <>
            <FieldItem label="Project">
              <Line typed>{project.title}</Line>
              <Line quiet>{project.requestId}</Line>
            </FieldItem>
            <FieldItem label="Department or association">
              <Line typed>{project.group ?? "-"}</Line>
            </FieldItem>
            <FieldItem label="Leader">
              <Line typed>{project.leader?.name ?? "-"}</Line>
              <Line quiet typed>
                {project.leader?.email}
              </Line>
            </FieldItem>
          </>
        )}
        <FieldItem label="Bought">
          <Line>{payment.bought}</Line>
        </FieldItem>
        <FieldItem label="Fee">
          <Line>{payment.fee}</Line>
        </FieldItem>
        <FieldItem label="Received">
          <Line>{payment.received}</Line>
        </FieldItem>
        <FieldItem label="Refunded">
          <Line>{payment.refunded ?? "-"}</Line>
          {payment.onItsWay && (
            <Line quiet>{`${payment.onItsWay} on its way`}</Line>
          )}
        </FieldItem>
        <FieldItem label="Settled">
          <Line>{payment.settledAt ? day(payment.settledAt) : "-"}</Line>
          {payment.takenBackAt && (
            <Line quiet>{`Taken back ${day(payment.takenBackAt)}`}</Line>
          )}
        </FieldItem>
        <FieldItem label="Paid with">
          <Line>{payment.paidWith}</Line>
        </FieldItem>
        {payment.linkedDesign !== undefined && (
          <FieldItem label="Linked design">
            {payment.linkedDesign ? (
              <>
                <Line typed>{payment.linkedDesign.title}</Line>
                <Line quiet>{payment.linkedDesign.requestId}</Line>
              </>
            ) : (
              <Line>Not used yet</Line>
            )}
          </FieldItem>
        )}
      </FieldGrid>
    </TableBox>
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
    <TableBox title={title}>
      <FieldGrid>
        {workspace && (
          <>
            <FieldItem label="Workspace">
              <Line typed>{workspace.title}</Line>
            </FieldItem>
            <FieldItem label="Owner">
              <Line typed>{workspace.owner?.name ?? "-"}</Line>
              <Line quiet typed>
                {workspace.owner?.email}
              </Line>
            </FieldItem>
          </>
        )}
        <FieldItem label="Bought">
          <Line>{payment.bought}</Line>
        </FieldItem>
        <FieldItem label="Price">
          <Line>{payment.price}</Line>
        </FieldItem>
        <FieldItem label="Received">
          <Line>{payment.received}</Line>
        </FieldItem>
        <FieldItem label="Refunded">
          <Line>{payment.refunded}</Line>
          {payment.onItsWay && (
            <Line quiet>{`${payment.onItsWay} on its way`}</Line>
          )}
        </FieldItem>
        <FieldItem label="Plan given">
          <Line>{payment.planGiven}</Line>
        </FieldItem>
        <FieldItem label="Plan before">
          <Line>{payment.planBefore}</Line>
        </FieldItem>
        <FieldItem label="Projects finished meanwhile">
          <Line>
            {payment.projectsFinished === null
              ? "-"
              : `${payment.projectsFinished}`}
          </Line>
        </FieldItem>
      </FieldGrid>
    </TableBox>
  )
}

const earlierTitle = ({ takenBackAt, endedAt }: ShownPayment) =>
  takenBackAt
    ? `Earlier payment, refunded ${day(takenBackAt)}`
    : `Earlier payment, ended ${endedAt ? day(endedAt) : "-"}`

const earlierPlanTitle = ({
  takenBackAt,
  endedAt,
  settledAt,
}: ShownPlanPayment) =>
  takenBackAt
    ? `Earlier payment, refunded ${day(takenBackAt)}`
    : endedAt
      ? `Earlier payment, cancelled ${day(endedAt)}`
      : settledAt
        ? `Earlier payment, settled ${day(settledAt)}`
        : "Earlier payment"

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
        <div className="@container relative flex flex-col gap-6">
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
                  title={place === 0 ? "Payment" : earlierPlanTitle(each)}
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
          <TableBox title="History">
            <DataTable
              label="History"
              columns={["Date", "Who", "What"]}
              widths={widthsOf(["short", "standard", "long"])}
            >
              {opened.history.map((line) => (
                <DataRow key={line.id}>
                  <DataCell label="Date">
                    <span className="whitespace-nowrap">{day(line.at)}</span>
                  </DataCell>
                  <DataCell label="Who">
                    <Line typed>{line.who}</Line>
                  </DataCell>
                  <DataCell label="What">
                    <Line typed>{line.what}</Line>
                  </DataCell>
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
