import { PlusIcon } from "@phosphor-icons/react/ssr"

import { LookCell, LookFrame } from "@/components/look/frame"
import { ComparisonTable } from "@/components/website/comparison-table"
import { plans } from "@/lib/plan-passes"
import type { PlansOnSale } from "@/lib/plan-prices"
import { comparePlans, plansShown } from "@/lib/website"

// Every row of the plans that can be had, closed at first. With one plan there is nothing to
// compare and it is not there. The browser opens it, so it needs no JavaScript.
export function PlansCompare({
  onSale = plansShown,
}: {
  onSale?: PlansOnSale
}) {
  const comparison = comparePlans(plans, onSale)

  return comparison.columns.length < 2 ? null : (
    <LookFrame>
      <LookCell className="look-table look-plans">
        <details className="plans-compare">
          <summary className="look-focus look-caption-row px-(--look-pad) py-3">
            <span className="look-caption look-name">Compare every row</span>
            <span aria-hidden className="look-arrow plans-compare-sign">
              <PlusIcon className="size-4" />
            </span>
          </summary>
          <ComparisonTable
            label="Plans"
            compares="Plan"
            comparison={comparison}
          />
        </details>
      </LookCell>
    </LookFrame>
  )
}
