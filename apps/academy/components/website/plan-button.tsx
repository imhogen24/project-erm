import type { ComponentProps } from "react"

import { LookButton } from "@/components/look/look-button"
import { LookLink } from "@/components/look/look-link"
import { plans, type PlanKey } from "@/lib/plan-passes"
import { START_HREF } from "@/lib/website"

// The way to a plan that can be had now: signing up. The plan itself is picked there.
export function PlanButton({
  plan,
  tone,
  size,
}: {
  plan: PlanKey
} & Pick<ComponentProps<typeof LookButton>, "tone" | "size">) {
  return (
    <LookButton asChild tone={tone} size={size}>
      <LookLink href={START_HREF}>
        {plan === "academy_free" ? "Start free" : `Choose ${plans[plan].name}`}
      </LookLink>
    </LookButton>
  )
}
