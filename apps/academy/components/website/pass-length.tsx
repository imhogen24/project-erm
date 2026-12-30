"use client"

import { createContext, use, useState, type ReactNode } from "react"

import {
  ToggleGroup,
  ToggleGroupItem,
} from "@imhogen/ui/components/ui/toggle-group"
import {
  firstLength,
  longPassSaving,
  passLengths,
  type PassLength,
} from "@/lib/plan-prices"
import type { PlanPrice } from "@/lib/website"

type Chosen = { weeks: PassLength; choose: (weeks: PassLength) => void }

const PassLengthContext = createContext<Chosen>({
  weeks: firstLength(),
  choose: () => undefined,
})

// How long a pass lasts, for the switch and every price inside it. Without JavaScript it
// stays on the length that costs less a week.
export function PassLengthChoice({ children }: { children: ReactNode }) {
  const [weeks, choose] = useState<PassLength>(firstLength())

  return (
    <PassLengthContext value={{ weeks, choose }}>{children}</PassLengthContext>
  )
}

const saving = longPassSaving()

// The switch over the plans. A screen reader hears the new price of each paid plan once
// somebody changes it.
export function PassLengthSwitch({
  paid,
}: {
  paid: { name: string; prices: PlanPrice[] }[]
}) {
  const { weeks, choose } = use(PassLengthContext)
  const [isChanged, setIsChanged] = useState(false)

  return (
    <>
      <ToggleGroup
        type="single"
        spacing={0}
        aria-label="How long a pass lasts"
        value={`${weeks}`}
        className="segmented shrink-0"
        onValueChange={(value) => {
          const next = passLengths.find((each) => `${each}` === value)

          // One is always chosen: pressing it again gives an empty value.
          if (next !== undefined) {
            choose(next)
            setIsChanged(true)
          }
        }}
      >
        {passLengths.map((each) => (
          <ToggleGroupItem
            key={each}
            value={`${each}`}
            className="segmented-item px-4!"
          >
            {each} weeks
            {each === 32 && saving && (
              <span className="font-normal text-(--look-quiet)">
                {saving.isForAll ? "saves" : "saves up to"} {saving.percent}%
              </span>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p role="status" className="sr-only">
        {isChanged &&
          paid
            .map(({ name, prices }) => {
              const { amount, time } = priceFor(prices, weeks)

              return `${name}, ${amount} ${time}.`
            })
            .join(" ")}
      </p>
    </>
  )
}

const priceFor = (prices: PlanPrice[], weeks: PassLength) =>
  prices.find((each) => each.weeks === weeks) ?? prices[0]!

// The price of a plan for the length that is chosen.
export function PassPrice({ prices }: { prices: PlanPrice[] }) {
  return <Price price={priceFor(prices, use(PassLengthContext).weeks)} />
}

// The amount, the largest thing of a plan, with its time in small beside it.
export const Price = ({ price: { amount, time } }: { price: PlanPrice }) => (
  <p className="flex items-baseline gap-2">
    <span className="plan-price tabular-nums">{amount}</span>
    <span className="look-body whitespace-nowrap">{time}</span>
  </p>
)
