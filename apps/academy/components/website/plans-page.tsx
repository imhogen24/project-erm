import { LookFrame, LookCell } from "@/components/look/frame"
import { LookHeading, LookSection } from "@/components/look/section"
import { ClosingFeeBox } from "@/components/website/closing-fee-box"
import { PlansTable } from "@/components/website/plans-table"
import { WebsitePage } from "@/components/website/website-page"
import { PLANS_PATH } from "@/lib/website-theme"

// The public page /plans: every row of the three plans, and the closing fee. It reads no
// session, no cookie and no database.
export function PlansPage() {
  return (
    <WebsitePage current={PLANS_PATH}>
      <div className="look-width pt-20 pb-(--look-section) md:pt-32">
        <div className="look-text pb-(--look-heading-gap)">
          <LookHeading as="h1" second="Start on the free one.">
            Compare the plans.
          </LookHeading>
        </div>
        <LookFrame>
          <LookCell className="look-table look-plans">
            <PlansTable />
          </LookCell>
        </LookFrame>
      </div>
      <LookSection
        id="closing-fee"
        heading="The closing fee."
        second="Paid once per project, at the end."
      >
        <ClosingFeeBox />
      </LookSection>
    </WebsitePage>
  )
}
