import { ArrowRightIcon, CheckIcon } from "@phosphor-icons/react/ssr"

import { LookCell, LookFrame } from "@/components/look/frame"
import { LookLink } from "@/components/look/look-link"
import { ComingSoon } from "@/components/website/coming-soon"
import { PlanButton } from "@/components/website/plan-button"
import { plans } from "@/lib/plan-passes"
import type { PlansOnSale } from "@/lib/plan-prices"
import { planCells, plansWithoutMark } from "@/lib/website"
import { PLANS_PATH } from "@/lib/website-theme"

// The three plans side by side. Takes what is on sale, so a test can sell one.
export function PlanCells({
  onSale = plansWithoutMark,
}: {
  onSale?: PlansOnSale
}) {
  return (
    <LookFrame className="lg:grid-cols-3">
      {planCells(plans, onSale).map(
        ({ key, name, isFor, prices, isComing, lines }) => (
          <LookCell key={key} className="p-(--look-pad)">
            <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="look-name look-caption">{name}</h3>
              {isComing && <ComingSoon />}
            </div>
            <p className="look-body">{isFor}</p>
            <p className="look-name look-caption mt-8 max-w-56 lg:min-h-14">
              {prices.map((price) => (
                <span key={price} className="block">
                  {price}
                </span>
              ))}
            </p>
            <ul className="look-body mt-6 flex flex-col gap-2.5 border-t border-(--look-line) pt-6">
              {lines.map((line) => (
                <li key={line.text} className="flex gap-3">
                  <CheckIcon aria-hidden className="mt-1.5 size-3.5 shrink-0" />
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {line.text}
                    {line.isComing && <ComingSoon />}
                  </span>
                </li>
              ))}
            </ul>
            {!isComing && (
              <div className="mt-auto pt-8">
                <PlanButton
                  plan={key}
                  tone={key === "academy_free" ? "first" : "quiet"}
                />
              </div>
            )}
          </LookCell>
        )
      )}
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
    </LookFrame>
  )
}
