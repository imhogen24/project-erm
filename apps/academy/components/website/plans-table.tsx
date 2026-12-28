import Link from "next/link"

import { Button } from "@imhogen/ui/components/ui/button"
import { ComparisonTable } from "@/components/website/comparison-table"
import { plans } from "@/lib/plan-passes"
import { paidPlans, type PlansOnSale } from "@/lib/plan-prices"
import { comparePlans, plansWithoutMark, START_HREF } from "@/lib/website"

// The plans on the public website. One that is on sale has a button to sign up, and one
// that is not has its mark in place of it. Takes what is on sale, so a test can sell one.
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
          <Button asChild size="sm">
            <Link href={START_HREF}>Start free</Link>
          </Button>
        ),
        ...Object.fromEntries(
          sold.map((plan) => [
            plan,
            <Button key={plan} asChild size="sm" variant="secondary">
              <Link href={START_HREF}>Choose {plans[plan].name}</Link>
            </Button>,
          ])
        ),
      }}
    />
  )
}
