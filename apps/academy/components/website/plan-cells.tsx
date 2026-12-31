import { CheckIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import { LookCell, LookFrame } from "@/components/look/frame"
import { LookChip } from "@/components/look/panel"
import { PassPrice, Price } from "@/components/website/pass-length"
import { PlanButton } from "@/components/website/plan-button"
import type { PlanKey } from "@/lib/plan-passes"
import { plansOnSale, type PlansOnSale } from "@/lib/plan-prices"
import type { PlanCell } from "@/lib/website"

// The three plans side by side, each part on the same line in all of them. Its
// price follows PassLengthSwitch; in short, as on the landing page, it says both lengths and
// not what comes before. On the page Plan of a workspace (`here`) it says both lengths too,
// marks the plan in force, and has the buttons that page gives it. Takes what is on sale, so
// a test can sell one.
export function PlanCells({
  cells,
  isShort = false,
  onSale = plansOnSale,
  here,
  children,
}: {
  cells: PlanCell[]
  isShort?: boolean
  onSale?: PlansOnSale
  here?: {
    // The plan in force.
    plan: PlanKey
    // Left out where no plan has a button, so that no room is kept for one.
    buttonOf?: (plan: PlanKey) => ReactNode
  }
  // Across the foot of the frame.
  children?: ReactNode
}) {
  const hasBothPrices = isShort || here !== undefined

  // Right under the page's heading on /plans, and under a section's elsewhere.
  const Name = hasBothPrices ? "h3" : "h2"

  // The plan that stands out a little.
  const lit = here?.plan ?? "capstone_pro"

  return (
    <LookFrame className="lg:grid-cols-3">
      {cells.map(({ key, name, isFor, prices, before, lines }) => {
        const [first, other] = prices

        return (
          <LookCell
            key={key}
            className={
              key === lit ? "look-lit p-(--look-pad)" : "p-(--look-pad)"
            }
          >
            {here ? (
              <div className="flex min-h-6 flex-wrap items-center gap-x-2">
                <Name className="look-name look-caption">{name}</Name>
                {key === lit && <LookChip>Your plan</LookChip>}
              </div>
            ) : (
              <Name className="look-name look-caption">{name}</Name>
            )}
            <p className="look-body">{isFor}</p>
            <div className="mt-6">
              {hasBothPrices ? (
                <Price price={first!} />
              ) : (
                <PassPrice prices={prices} />
              )}
            </div>
            {hasBothPrices && (
              <p className="look-body tabular-nums max-lg:empty:hidden lg:min-h-6">
                {key !== "academy_free" && `${other!.amount} ${other!.time}`}
              </p>
            )}
            {here ? (
              here.buttonOf && (
                <div className="plan-button mt-6 max-lg:empty:hidden">
                  {here.buttonOf(key)}
                </div>
              )
            ) : (
              <div className="mt-6">
                <PlanButton plan={key} onSale={onSale} />
              </div>
            )}
            {!isShort && <p className="look-body look-name mt-8">{before}</p>}
            <ul
              className={`look-body flex flex-col gap-2.5 pb-2 ${isShort ? "mt-8" : "mt-4"}`}
            >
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
          </LookCell>
        )
      })}
      {children}
    </LookFrame>
  )
}
