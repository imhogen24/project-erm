import { LookCaption, LookCell, LookFrame } from "@/components/look/frame"
import { LookSection } from "@/components/look/section"
import { LookScene } from "@/components/look/scene"
import { Notice } from "@/components/website/notice"
import { PlanButton } from "@/components/website/plan-button"
import { PlanCells } from "@/components/website/plan-cells"
import { PriceScene } from "@/components/website/scenes/price-scene"
import { paidPlans, type PlansOnSale } from "@/lib/plan-prices"
import { closingFeeRows, planCells, plansShown } from "@/lib/website"
import { PLANS_PATH } from "@/lib/website-theme"

const [project] = closingFeeRows

const [free] = planCells()

const link = { href: PLANS_PATH, label: "See the plans" }

// The part of the landing page about what Academy costs: the line of figures in short, and
// the notice with a strip for each student. With paid plans on sale the plans stand under
// it. Takes what is on sale, so a test can draw every case.
export function PlansSection({
  onSale = plansShown,
}: {
  onSale?: PlansOnSale
}) {
  const hasChoice = paidPlans.some((plan) => onSale[plan])
  const { isFor, fee, each, splits } = project!

  return (
    <LookSection
      id="plans"
      heading="Start for nothing."
      second="Pay once, at the end."
    >
      <div className="flex flex-col max-md:*:not-first:border-t-0 md:gap-2">
        <LookFrame className="lg:grid-cols-[2fr_1fr]">
          <LookCell>
            <div className="flex min-h-96 items-center px-(--look-pad) pt-(--look-pad)">
              <PriceScene isShort className="w-full" />
            </div>
            <LookCaption name="Free until the last phase">
              Every phase before it costs nothing.
            </LookCaption>
          </LookCell>
          <LookCell>
            <LookScene className="flex h-96 justify-center px-(--look-pad) pt-9 [--notice-gap:1.5rem] [--notice-strip:7.5rem] [--notice-width:18.5rem]">
              <Notice
                isFor={isFor}
                fee={fee}
                text={splits[0]!.text}
                shares={splits[0]!.shares}
              />
            </LookScene>
            <LookCaption name={`One closing fee of ${fee}`} link={link}>
              That is {each} for each of four.
            </LookCaption>
          </LookCell>
          {!hasChoice && (
            <LookCell className="justify-between gap-6 p-(--look-pad) sm:flex-row sm:items-center lg:col-span-2">
              <p className="look-caption">
                <span className="look-name">{free!.name}.</span> {free!.isFor}.
              </p>
              <div className="flex">
                <PlanButton plan="academy_free" tone="first" />
              </div>
            </LookCell>
          )}
        </LookFrame>
        {hasChoice && <PlanCells onSale={onSale} />}
      </div>
    </LookSection>
  )
}
