import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// Facts about one thing, each a small grey label over what it says, as many to a line as
// there is room for.
export function LookDetails({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("look-details", className)}>{children}</div>
}

export function LookDetail({
  label,
  isWide = false,
  children,
}: {
  label: ReactNode
  // A long text takes the whole line.
  isWide?: boolean
  children: ReactNode
}) {
  return (
    <div data-wide={isWide} className="look-detail">
      <span className="look-detail-label">{label}</span>
      <div className="look-detail-says">{children}</div>
    </div>
  )
}
