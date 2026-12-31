import { LookCell, LookFrame } from "@/components/look/frame"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookLink } from "@/components/look/look-link"
import { LookHeading, LookSection } from "@/components/look/section"
import { ClosingFees } from "@/components/website/closing-fees"
import { ComparisonTable } from "@/components/website/comparison-table"
import {
  PassLengthChoice,
  PassLengthSwitch,
} from "@/components/website/pass-length"
import { PlanCells } from "@/components/website/plan-cells"
import { WebsitePage } from "@/components/website/website-page"
import { plansOnSale, type PlansOnSale } from "@/lib/plan-prices"
import { planCells, publicComparison, START_HREF } from "@/lib/website"
import { PLANS_PATH } from "@/lib/website-theme"

// The public page /plans: the three plans, every row of them, and the closing fee. It reads
// no session, no cookie and no database. Takes what is on sale, so a test can sell one, and
// whether there is a quote for the footer to lead to.
export function PlansPage({
  hasQuotes,
  onSale = plansOnSale,
}: {
  hasQuotes: boolean
  onSale?: PlansOnSale
}) {
  const cells = planCells()

  return (
    <WebsitePage current={PLANS_PATH} hasQuotes={hasQuotes}>
      <div className="look-width pt-12 pb-(--look-section) md:pt-20">
        <PassLengthChoice>
          <div className="look-text flex flex-col gap-6 pb-8 md:flex-row md:items-end md:justify-between md:pb-10">
            <LookHeading as="h1" second="Every project starts on Academy Free.">
              Plans.
            </LookHeading>
            <PassLengthSwitch
              paid={cells
                .filter(({ key }) => key !== "academy_free")
                .map(({ name, prices }) => ({ name, prices }))}
            />
          </div>
          <PlanCells cells={cells} onSale={onSale} />
        </PassLengthChoice>
      </div>
      <LookSection id="compare" heading="Compare the plans.">
        <LookFrame>
          <LookCell className="look-table look-plans">
            <ComparisonTable
              label="Plans"
              compares="Plan"
              comparison={publicComparison()}
              isGrouped
            />
          </LookCell>
        </LookFrame>
      </LookSection>
      <LookSection
        id="closing-fee"
        heading="The closing fee."
        second="On Academy Free, your team pays it once, with the last phase."
      >
        <ClosingFees />
      </LookSection>
      <section
        aria-labelledby="start-heading"
        className="look-width flex flex-col items-center pt-16 pb-32 text-center md:pt-24 md:pb-56"
      >
        <h2 id="start-heading" className="look-closing">
          Start with a brief.
        </h2>
        <div data-size="large" className="look-line mt-10">
          <Button asChild>
            <LookLink href={START_HREF}>Start Project</LookLink>
          </Button>
        </div>
      </section>
    </WebsitePage>
  )
}
