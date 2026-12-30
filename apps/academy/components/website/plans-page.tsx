import { LookButton } from "@/components/look/look-button"
import { LookLink } from "@/components/look/look-link"
import { LookHeading, LookSection } from "@/components/look/section"
import { ClosingFees } from "@/components/website/closing-fees"
import { FreeCells } from "@/components/website/free-cells"
import { MachineParts } from "@/components/website/machine/machine"
import { PlanCells } from "@/components/website/plan-cells"
import { PlansCompare } from "@/components/website/plans-compare"
import { PriceScene } from "@/components/website/scenes/price-scene"
import { WebsitePage } from "@/components/website/website-page"
import { closingFees, ghsText } from "@/lib/closing-fee"
import { paidPlans, type PlansOnSale } from "@/lib/plan-prices"
import { plansShown, START_HREF } from "@/lib/website"
import { PLANS_PATH } from "@/lib/website-theme"

const StartProject = () => (
  <LookButton asChild tone="first">
    <LookLink href={START_HREF}>Start Project</LookLink>
  </LookButton>
)

// The plans once there is more than the free one, and until then what that one has.
function Plans({ onSale }: { onSale: PlansOnSale }) {
  return paidPlans.some((plan) => onSale[plan]) ? (
    <LookSection
      id="choose"
      heading="Pick your plan."
      second="Every one starts with the first phase."
    >
      <div className="flex flex-col max-md:*:not-first:border-t-0 md:gap-2">
        <PlanCells onSale={onSale} />
        <PlansCompare onSale={onSale} />
      </div>
    </LookSection>
  ) : (
    <LookSection
      id="included"
      heading="All of this from the first day."
      second="No card and no trial."
    >
      <FreeCells />
    </LookSection>
  )
}

// The public page /plans: what Academy costs and when, as one line of figures, then what
// there is for it and the closing fees. It reads no session, no cookie and no database.
// Takes what is on sale, so a test can draw every case.
export function PlansPage({ onSale = plansShown }: { onSale?: PlansOnSale }) {
  return (
    <WebsitePage current={PLANS_PATH}>
      <MachineParts />
      <div className="look-width overflow-x-clip pt-8 pb-(--look-section) md:pt-28">
        <div className="look-text">
          <LookHeading
            as="h1"
            second={`Then ${ghsText(closingFees.project)}, once.`}
          >
            Free until the last phase.
          </LookHeading>
          <div className="mt-6 md:mt-9">
            <StartProject />
          </div>
          <PriceScene className="mt-7 md:mt-26" />
        </div>
      </div>
      <Plans onSale={onSale} />
      <LookSection
        id="closing-fee"
        heading="The closing fee."
        second="Your team pays it once, with the last phase."
      >
        <ClosingFees />
      </LookSection>
      <section
        aria-labelledby="start-heading"
        className="look-width flex flex-col items-center pt-16 pb-32 text-center md:pt-24 md:pb-56"
      >
        <h2 id="start-heading" className="look-closing">
          Start today.
          <br /> Pay at the end.
        </h2>
        <div className="mt-10">
          <StartProject />
        </div>
      </section>
    </WebsitePage>
  )
}
