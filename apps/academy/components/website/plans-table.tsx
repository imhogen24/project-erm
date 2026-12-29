import { ComparisonTable } from "@/components/website/comparison-table"
import { PlanButton } from "@/components/website/plan-button"
import { plans } from "@/lib/plan-passes"
import { paidPlans, type PlansOnSale } from "@/lib/plan-prices"
import { comparePlans, plansWithoutMark } from "@/lib/website"

// Every row of the plans on the public page Plans. One that is on sale has a button to
// sign up, and one that is not has its mark in place of it. Takes what is on sale, so a
// test can sell one.
export function PlansTable({
  onSale = plansWithoutMark,
}: {
  onSale?: PlansOnSale
}) {
  const sold = paidPlans.filter((plan) => onSale[plan])

  return (
    <ComparisonTable
      label="Plans"
      compares="Plan"
      comparison={comparePlans(plans, onSale)}
      actions={{
        academy_free: (
          <PlanButton plan="academy_free" tone="first" size="small" />
        ),
        ...Object.fromEntries(
          sold.map((plan) => [
            plan,
            <PlanButton key={plan} plan={plan} size="small" />,
          ])
        ),
      }}
    />
  )
}
