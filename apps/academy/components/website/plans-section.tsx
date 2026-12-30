import { ArrowRightIcon } from "@phosphor-icons/react/ssr"

import { LookCell } from "@/components/look/frame"
import { LookLink } from "@/components/look/look-link"
import { LookSection } from "@/components/look/section"
import { PlanCells } from "@/components/website/plan-cells"
import type { PlansOnSale } from "@/lib/plan-prices"
import { planCells } from "@/lib/website"
import { PLANS_PATH } from "@/lib/website-theme"

// The part of the landing page about what Academy costs: the three plans in one frame, and
// the way to /plans. Takes what is on sale, so a test can sell one.
export const PlansSection = ({ onSale }: { onSale?: PlansOnSale }) => (
  <LookSection
    id="plans"
    heading="Start free."
    second="On Academy Free you pay once, at the end."
  >
    <PlanCells isShort cells={planCells({ isShort: true })} onSale={onSale}>
      <LookCell className="look-caption-row flex-row px-(--look-pad) py-5 lg:col-span-3">
        <p className="look-caption">
          <span className="look-name">Every row.</span> Compare the three plans
          line by line.
        </p>
        <LookLink href={PLANS_PATH} className="look-arrow look-focus">
          <ArrowRightIcon aria-hidden className="size-4" />
          <span className="sr-only">Compare the plans</span>
        </LookLink>
      </LookCell>
    </PlanCells>
  </LookSection>
)
