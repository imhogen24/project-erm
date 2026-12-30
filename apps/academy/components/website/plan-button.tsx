import { Button } from "@imhogen/ui/components/ui/button"
import { LookLink } from "@/components/look/look-link"
import { plans, type PlanKey } from "@/lib/plan-passes"
import type { PlansOnSale } from "@/lib/plan-prices"
import { START_HREF } from "@/lib/website"

// The one button of a plan. It leads to signing up, where every project starts on Academy
// Free, and names the plan only once that one can be bought. Academy Free's is the white one.
export function PlanButton({
  plan,
  onSale,
}: {
  plan: PlanKey
  onSale: PlansOnSale
}) {
  const isFree = plan === "academy_free"

  return (
    <Button
      asChild
      variant={isFree ? "default" : "secondary"}
      className="w-full"
    >
      <LookLink href={START_HREF}>
        {isFree || !onSale[plan]
          ? "Start Project"
          : `Choose ${plans[plan].name}`}
      </LookLink>
    </Button>
  )
}
