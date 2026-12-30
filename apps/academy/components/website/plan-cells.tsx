import { CheckIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import { LookCell, LookFrame } from "@/components/look/frame"
import { PassPrice, Price } from "@/components/website/pass-length"
import { PlanButton } from "@/components/website/plan-button"
import { plansOnSale, type PlansOnSale } from "@/lib/plan-prices"
import type { PlanCell } from "@/lib/website"

// The three plans side by side, each part on the same line in all of them. Its
// price follows PassLengthSwitch; in short, as on the landing page, it says both lengths and
// not what comes before. Takes what is on sale, so a test can sell one.
export function PlanCells({
  cells,
  isShort = false,
  onSale = plansOnSale,
  children,
}: {
  cells: PlanCell[]
  isShort?: boolean
  onSale?: PlansOnSale
  // Across the foot of the frame.
  children?: ReactNode
}) {
  // Right under the page's heading on /plans, and under a section's on the landing page.
  const Name = isShort ? "h3" : "h2"

  return (
    <LookFrame className="lg:grid-cols-3">
      {cells.map(({ key, name, isFor, prices, before, lines }) => {
        const [first, other] = prices

        return (
          <LookCell
            key={key}
            className={
              key === "capstone_pro"
                ? "look-lit p-(--look-pad)"
                : "p-(--look-pad)"
            }
          >
            <Name className="look-name look-caption">{name}</Name>
            <p className="look-body">{isFor}</p>
            <div className="mt-6">
              {isShort ? (
                <Price price={first!} />
              ) : (
                <PassPrice prices={prices} />
              )}
            </div>
            {isShort && (
              <p className="look-body tabular-nums max-lg:empty:hidden lg:min-h-6">
                {key !== "academy_free" && `${other!.amount} ${other!.time}`}
              </p>
            )}
            <div className="mt-6">
              <PlanButton plan={key} onSale={onSale} />
            </div>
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
