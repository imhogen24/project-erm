import { CheckIcon, XIcon } from "@phosphor-icons/react/ssr"

import { LookRing } from "@/components/look/ring"
import { cn } from "@imhogen/ui/lib/utils"

// How one row of a list stands: a tick in ink once it is in order, an empty ring before
// that, and a red cross for what failed. In a list the light is not spent on every tick, so
// orange stays with the dial and the rings of the phases. The word is always there too.
export function LookMark({
  is,
  className,
}: {
  is: "done" | "open" | "failed"
  className?: string
}) {
  if (is === "open") {
    return <LookRing part={0} className={className} />
  }

  const Icon = is === "done" ? CheckIcon : XIcon

  return (
    <Icon
      aria-hidden
      weight="bold"
      data-is={is}
      className={cn("look-mark size-3.5 shrink-0", className)}
    />
  )
}
