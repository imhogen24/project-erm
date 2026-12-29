import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A drawing of the app, or of what a project makes: out of reach of the pointer, the
// keyboard and a screen reader. What it shows is said beside it, in the caption or in
// `says`.
export function LookScene({
  says,
  className,
  children,
}: {
  // One sentence for a screen reader, where no caption tells it.
  says?: string
  className?: string
  children: ReactNode
}) {
  return (
    <>
      {says && <p className="sr-only">{says}</p>}
      <div aria-hidden inert className={cn("look-scene", className)}>
        {children}
      </div>
    </>
  )
}
