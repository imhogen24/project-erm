import { CheckIcon } from "@phosphor-icons/react/ssr"

import { LookCell, LookFrame } from "@/components/look/frame"
import { PlanButton } from "@/components/website/plan-button"
import { plans } from "@/lib/plan-passes"
import type { PlansOnSale } from "@/lib/plan-prices"
import { planCells, plansShown } from "@/lib/website"

// The plans that can be had, side by side: Academy Free and each one on sale. Takes what is
// on sale, so a test can sell one.
export function PlanCells({ onSale = plansShown }: { onSale?: PlansOnSale }) {
  const cells = planCells(plans, onSale)

  return (
    <LookFrame
      className={cells.length > 2 ? "lg:grid-cols-3" : "lg:grid-cols-2"}
    >
      {cells.map(({ key, name, isFor, prices, lines }) => {
        const [first, ...others] = prices

        return (
          <LookCell key={key} className="p-(--look-pad)">
            <h3 className="look-name look-caption">{name}</h3>
            <p className="look-body">{isFor}</p>
            <div className="mt-12 lg:min-h-18">
              <p className="look-statement tabular-nums">{first}</p>
              {others.map((price) => (
                <p key={price} className="look-body mt-1 tabular-nums">
                  {price}
                </p>
              ))}
            </div>
            <ul className="look-body mt-8 flex flex-col gap-2.5 border-t border-(--look-line) pt-7 pb-10">
              {lines.map((line) => (
                <li key={line} className="flex gap-3">
                  <CheckIcon
                    aria-hidden
                    className="mt-1.25 size-3.5 shrink-0 text-foreground"
                  />
                  {line}
                </li>
              ))}
            </ul>
            <div className="mt-auto flex">
              <PlanButton
                plan={key}
                tone={key === "academy_free" ? "first" : "quiet"}
              />
            </div>
          </LookCell>
        )
      })}
    </LookFrame>
  )
}
