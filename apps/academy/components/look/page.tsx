import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A page outside the frame, such as Page not found or a public portfolio: one panel in the
// middle of the ground, with what stands over it, such as the logo.
export function LookPage({
  above,
  className,
  children,
}: {
  above?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("look-alone", className)}>
      {above}
      <main className="look-main">{children}</main>
    </div>
  )
}
