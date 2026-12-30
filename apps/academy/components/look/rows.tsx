import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// Rows that belong together, under their name and how many there are.
export function LookGroup({
  title,
  count,
  className,
  children,
}: {
  title: string
  count?: number
  className?: string
  children: ReactNode
}) {
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
      <h2 className="look-group-title">
        {title}
        {count !== undefined && <span aria-hidden>{count}</span>}
      </h2>
      {children}
    </section>
  )
}
