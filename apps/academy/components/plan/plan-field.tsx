import { FieldLegend, FieldSet } from "@imhogen/ui/components/ui/field"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import { planKeys, plans, pricesText, type PlanKey } from "@/lib/plan-passes"
import type { PaidPlan } from "@/lib/plan-prices"

// The plan a student wants for their new workspace, on Set up your account: Academy Free
// and every plan that can be bought. It always has an answer.
export function PlanField({
  value,
  onChange,
  sold,
}: {
  value: PlanKey
  onChange: (plan: PlanKey) => void
  sold: readonly PaidPlan[]
}) {
  return (
    <FieldSet className="gap-2">
      <FieldLegend className="text-sm">Plan</FieldLegend>
      <RadioGroup
        aria-label="Plan"
        value={value}
        // Pressing the chosen one again gives an empty value, which is no plan.
        onValueChange={(next) => {
          const plan = planKeys.find((key) => key === next)

          if (plan) {
            onChange(plan)
          }
        }}
        className="gap-2"
      >
        {planKeys.map((key) =>
          key === "academy_free" || sold.includes(key) ? (
            <label
              key={key}
              htmlFor={`plan-${key}`}
              className="tile-choice items-start p-3"
            >
              <RadioGroupItem
                value={key}
                id={`plan-${key}`}
                aria-label={plans[key].name}
                aria-describedby={
                  key === "academy_free" ? undefined : `plan-${key}-price`
                }
                className="mt-0.5"
              />
              <span className="flex min-w-0 flex-col gap-0.5 text-sm">
                <span className="font-medium">{plans[key].name}</span>
                {key !== "academy_free" && (
                  <span
                    id={`plan-${key}-price`}
                    className="text-muted-foreground"
                  >
                    {pricesText(key)}
                  </span>
                )}
              </span>
            </label>
          ) : null
        )}
      </RadioGroup>
    </FieldSet>
  )
}
