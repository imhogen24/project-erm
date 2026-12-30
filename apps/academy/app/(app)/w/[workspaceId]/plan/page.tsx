import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { AwaitPayment } from "@/components/closing-fee/await-payment"
import { PayFee } from "@/components/closing-fee/pay-buttons"
import { PayParts } from "@/components/closing-fee/pay-parts"
import { PaymentsBox } from "@/components/closing-fee/payments-box"
import { SharesBox } from "@/components/closing-fee/shares-box"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookGhost, LookGhostList, LookLoading } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import { BuyPlan } from "@/components/plan/buy-plan"
import { PlansBox } from "@/components/plan/plans-box"
import { PurchaseBox } from "@/components/plan/purchase-box"
import { plans } from "@/db/plans"
import { closingFeeMessages } from "@/lib/closing-payment"
import { checkPlanChargeAction, payPurchaseAction } from "@/lib/plan-actions"
import { paidPlanFrom, PLAN_BOX_ID, planPath } from "@/lib/plan-page"
import { myContext } from "@/lib/projects"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace } from "@/lib/workspaces"
import { readPlan } from "@/server/plans/read-plan"

async function readPlanParts({
  workspaceId,
  buy,
  reference,
}: {
  workspaceId: string
  buy: string | string[] | undefined
  reference: string | undefined
}) {
  const plan = await readPlan({
    ctx: await myContext(),
    input: { workspaceId, reference },
  })

  const { purchase } = plan

  const change =
    purchase?.mayChange &&
    plan.offers.find(({ offer }) => offer.plan === purchase.plan)

  const addWeeks = plan.offers.find(({ how }) => how === "add_weeks")

  return (
    <PayParts>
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
      {plan.endNote && (
        <div
          role="status"
          className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
        >
          <p className="font-medium">{plan.endNote.text}</p>
          {plan.endNote.kind === "ending" && addWeeks && (
            <BuyPlan
              workspaceId={workspaceId}
              purchaseId={purchase?.id}
              offer={addWeeks.offer}
              students={plan.students}
              chosen={
                purchase?.plan === addWeeks.offer.plan
                  ? purchase.mayChange
                  : undefined
              }
              label="Add weeks"
              isMain={!purchase}
            />
          )}
        </div>
      )}
      <LookBlock title="Plan" titleId={PLAN_BOX_ID} isTitleHidden>
        <LookDetails className="look-figures">
          <LookDetail label="Plan">{plans[plan.inForce].name}</LookDetail>
          {plan.until && <LookDetail label="Until">{plan.until}</LookDetail>}
          <LookDetail label="Active projects">{plan.activeProjects}</LookDetail>
          <LookDetail label="Closing fee">{plan.closingFee}</LookDetail>
        </LookDetails>
      </LookBlock>
      {purchase && (
        <PurchaseBox workspaceId={workspaceId} purchase={purchase}>
          <PayFee
            pay={payPurchaseAction.bind(null, workspaceId, purchase.id)}
            path={planPath(workspaceId)}
            share={purchase.mayPay ? purchase.own : undefined}
            left={purchase.mayPay ? purchase.left : undefined}
          />
          {change && (
            <BuyPlan
              workspaceId={workspaceId}
              purchaseId={purchase.id}
              offer={change.offer}
              students={plan.students}
              chosen={purchase.mayChange}
              label="Change"
            />
          )}
        </PurchaseBox>
      )}
      {purchase?.shares && <SharesBox shares={purchase.shares} />}
      <PlansBox
        workspaceId={workspaceId}
        plan={plan}
        opens={paidPlanFrom(buy)}
      />
      <PaymentsBox payments={plan.payments} />
    </PayParts>
  )
}

// The page's parts while the plan is read. What stands first is always the plan in force.
const PlanGhost = () => (
  <LookLoading>
    <div aria-hidden className="look-details look-figures px-2">
      {["w-24", "w-16", "w-32"].map((width) => (
        <div key={width} className="flex flex-col gap-2 py-1">
          <LookGhost className={width} />
          <LookGhost className={width} />
        </div>
      ))}
    </div>
    <LookGhostList rows={6} />
  </LookLoading>
)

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

  return (
    <AppFrame entered={entered} current={planPath(workspaceId)}>
      <PageSheet
        above={
          <BackLink href={workspacePath(workspaceId)} className="xl:hidden">
            Your projects
          </BackLink>
        }
        title="Plan"
      >
        <LookPart
          ghost={<PlanGhost />}
          read={() =>
            readPlanParts({
              workspaceId,
              buy,
              reference: [charge ?? []].flat()[0],
            })
          }
        />
      </PageSheet>
    </AppFrame>
  )
}
