import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { AppFrame } from "@/components/app-frame"
import { AwaitPayment } from "@/components/closing-fee/await-payment"
import { PayFee } from "@/components/closing-fee/pay-buttons"
import { PaymentsBox } from "@/components/closing-fee/payments-box"
import { SharesBox } from "@/components/closing-fee/shares-box"
import { BuyPlan } from "@/components/plan/buy-plan"
import { PlansBox } from "@/components/plan/plans-box"
import { PurchaseBox } from "@/components/plan/purchase-box"
import { Line } from "@/components/table-line"
import { plans } from "@/db/plans"
import { closingFeeMessages } from "@/lib/closing-payment"
import { checkPlanChargeAction, payPurchaseAction } from "@/lib/plan-actions"
import { paidPlanFrom, planPath } from "@/lib/plan-page"
import { myContext, orNotFound } from "@/lib/projects"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace } from "@/lib/workspaces"
import { readPlan } from "@/server/plans/read-plan"

// The plan a workspace is on, and where its members buy a larger one for 16 or 32 weeks.
// The owner or a leader starts the purchase, and then any member pays, or each student
// their share. Someone who comes back from the payment page reads here how it went.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<{
    buy?: string | string[]
    charge?: string | string[]
  }>
}) {
  const { workspaceId } = await params
  const { buy, charge } = await searchParams
  const entered = await enterWorkspace(workspaceId)
  const reference = [charge ?? []].flat()[0]

  const plan = await orNotFound(
    readPlan({ ctx: await myContext(), input: { workspaceId, reference } })
  )

  const { purchase } = plan

  const change =
    purchase?.mayChange &&
    plan.offers.find(({ offer }) => offer.plan === purchase.plan)

  const path = planPath(workspaceId)

  return (
    <AppFrame entered={entered} current={path}>
      <PageSheet
        above={
          <BackLink href={workspacePath(workspaceId)} className="xl:hidden">
            Your projects
          </BackLink>
        }
        title="Plan"
        wrapsActions
        actions={
          <>
            {purchase && change && (
              <BuyPlan
                key="change"
                workspaceId={workspaceId}
                purchaseId={purchase.id}
                offer={change.offer}
                students={plan.students}
                chosen={purchase.mayChange}
                label="Change"
              />
            )}
            {/* Always there, as it holds the message of a payment that was refused. */}
            <PayFee
              key="pay"
              pay={payPurchaseAction.bind(
                null,
                workspaceId,
                purchase?.id ?? ""
              )}
              path={path}
              share={purchase?.mayPay ? purchase.own : undefined}
              left={purchase?.mayPay ? purchase.left : undefined}
            />
          </>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          {plan.lastTry === "not_through" && (
            <p
              role="alert"
              data-tone="error"
              className="note-panel text-sm font-medium"
            >
              {closingFeeMessages.notThrough}
            </p>
          )}
          {plan.lastTry === "waiting" && reference && (
            <AwaitPayment
              check={checkPlanChargeAction.bind(null, workspaceId, reference)}
            />
          )}
          <TableBox title="Plan">
            <FieldGrid>
              <FieldItem label="Plan">
                <Line>{plans[plan.inForce].name}</Line>
              </FieldItem>
              {plan.until && (
                <FieldItem label="Until">
                  <Line>{plan.until}</Line>
                </FieldItem>
              )}
              <FieldItem label="Active projects">
                <Line>{plan.activeProjects}</Line>
              </FieldItem>
              <FieldItem label="Closing fee">
                <Line>{plan.closingFee}</Line>
              </FieldItem>
            </FieldGrid>
          </TableBox>
          {purchase && <PurchaseBox purchase={purchase} />}
          {purchase?.shares && <SharesBox shares={purchase.shares} />}
          <PlansBox
            workspaceId={workspaceId}
            plan={plan}
            opens={paidPlanFrom(buy)}
          />
          <PaymentsBox payments={plan.payments} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
