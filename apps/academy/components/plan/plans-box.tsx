import { LookBlock } from "@/components/look/block"
import { LookChip } from "@/components/look/panel"
import { BuyPlan } from "@/components/plan/buy-plan"
import { ComparisonTable } from "@/components/website/comparison-table"
import { PlanCells } from "@/components/website/plan-cells"
import { planKeys, type PlanKey } from "@/lib/plan-passes"
import type { PlanView } from "@/lib/plan-page"
import type { PaidPlan } from "@/lib/plan-prices"
import { closingFeeLine, planCells, publicComparison } from "@/lib/website"

// The three plans as the public page /plans has them, from the same parts, and every row of
// them under that. The plan in force is marked, and there is a button in each plan this
// person can buy here and now. A plan without one says nothing about it.
export function PlansBox({
  workspaceId,
  plan: { inForce, offers, purchase, students, endNote },
  opens,
}: {
  workspaceId: string
  plan: PlanView
  // The plan whose dialog is open at once.
  opens?: PaidPlan
}) {
  // The plan of the purchase that waits is changed with Change.
  const offered = offers.filter(({ offer }) => offer.plan !== purchase?.plan)

  // One button of the page is the main one: the first plan that can be bought, as long as
  // nothing waits to be paid and the note above does not offer more weeks.
  const main =
    purchase || endNote?.kind === "ending"
      ? undefined
      : planKeys.find((key) => offered.some(({ offer }) => offer.plan === key))

  const buttonOf = (key: PlanKey) => {
    const found = offered.find(({ offer }) => offer.plan === key)

    return (
      found && (
        <BuyPlan
          workspaceId={workspaceId}
          purchaseId={purchase?.id}
          offer={found.offer}
          students={students}
          label={
            found.how === "add_weeks" ? "Add weeks" : `Buy ${found.offer.name}`
          }
          isMain={key === main}
          isSmall={false}
          startsOpen={opens === key && purchase === undefined}
        />
      )
    )
  }

  return (
    <>
      <LookBlock title="Plans">
        <div className="plans-here">
          <PlanCells
            cells={planCells()}
            here={{
              plan: inForce,
              buttonOf: offered.length > 0 ? buttonOf : undefined,
            }}
          >
            <p className="look-cell look-body px-(--look-pad) py-3 lg:col-span-3">
              {closingFeeLine()}
            </p>
          </PlanCells>
        </div>
      </LookBlock>
      <LookBlock title="Compare plans">
        <div className="look-compare">
          <ComparisonTable
            label="Plans"
            compares="Plan"
            inBox
            comparison={publicComparison()}
            startsOn={opens ?? inForce}
            actions={{ [inForce]: <LookChip>Your plan</LookChip> }}
          />
        </div>
      </LookBlock>
    </>
  )
}
