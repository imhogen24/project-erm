import { LookBlock } from "@/components/look/block"
import { BuyPlan } from "@/components/plan/buy-plan"
import { ComparisonTable } from "@/components/website/comparison-table"
import { planKeys, plans } from "@/lib/plan-passes"
import type { PlanView } from "@/lib/plan-page"
import type { PaidPlan } from "@/lib/plan-prices"
import { comparePlans } from "@/lib/website"

// The table of the public website, with the plan in force marked and a button under each
// plan this person may buy. A plan that can be bought here has no mark "Coming soon".
export function PlansBox({
  workspaceId,
  plan: { inForce, offers, purchase, sold, students, endNote },
  opens,
}: {
  workspaceId: string
  plan: PlanView
  // The plan whose dialog is open at once.
  opens?: PaidPlan
}) {
  // One button of the page is the main one: the first plan that can be bought, as long as
  // nothing waits to be paid and the note above does not offer more weeks.
  const main =
    purchase || endNote?.kind === "ending"
      ? undefined
      : planKeys.find((key) => offers.some(({ offer }) => offer.plan === key))

  const actionsOf = (key: (typeof planKeys)[number]) => {
    // The plan of the purchase that waits is changed with Change.
    const found = offers.find(
      ({ offer }) => offer.plan === key && purchase?.plan !== key
    )

    return (
      <>
        {key === inForce && (
          <span className="status-chip w-fit">Your plan</span>
        )}
        {found && (
          <BuyPlan
            workspaceId={workspaceId}
            purchaseId={purchase?.id}
            offer={found.offer}
            students={students}
            label={
              found.how === "add_weeks"
                ? "Add weeks"
                : `Buy ${found.offer.name}`
            }
            isMain={key === main}
            isSmall
            startsOpen={opens === key && purchase === undefined}
          />
        )}
      </>
    )
  }

  return (
    <LookBlock title="Compare plans">
      <div className="look-compare">
        <ComparisonTable
          label="Plans"
          compares="Plan"
          inBox
          comparison={comparePlans(plans, {
            capstone_pro: sold.includes("capstone_pro"),
            studio_ai: sold.includes("studio_ai"),
          })}
          startsOn={opens ?? inForce}
          actions={Object.fromEntries(
            planKeys.map((key) => [key, actionsOf(key)])
          )}
        />
      </div>
    </LookBlock>
  )
}
