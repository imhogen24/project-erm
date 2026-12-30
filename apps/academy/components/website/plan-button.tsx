import type { ComponentProps } from "react"

import { LookButton } from "@/components/look/look-button"
import { LookLink } from "@/components/look/look-link"
import { plans, type PlanKey } from "@/lib/plan-passes"
import { START_HREF } from "@/lib/website"

// The way to a plan that can be had now: signing up. The plan itself is picked there. A paid
// one is named by its one word, and in full for a screen reader.
export function PlanButton({
  plan,
  tone,
  size,
}: {
  plan: PlanKey
} & Pick<ComponentProps<typeof LookButton>, "tone" | "size">) {
  const { name, shortName } = plans[plan]

  return (
    <LookButton asChild tone={tone} size={size}>
      {plan === "academy_free" ? (
        <LookLink href={START_HREF}>Start Project</LookLink>
      ) : (
        <LookLink href={START_HREF} aria-label={`Choose ${shortName}, ${name}`}>
          Choose {shortName}
        </LookLink>
      )}
    </LookButton>
  )
}
