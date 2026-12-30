import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// The facts of one thing, each its name in grey and what it says beside it.
export function LookDetails({ children }: { children: ReactNode }) {
  return (
    <div className="look-details">
      <dl>{children}</dl>
    </div>
  )
}

export function LookDetail({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="look-detail">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

// A second, quiet line of a fact.
export const LookUnder = ({ children }: { children: ReactNode }) => (
  <span className="look-under">{children}</span>
)

// A few numbers beside each other that are read together, such as what was asked and what
// arrived.
export function LookFigures({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("look-figures", className)}>
      <dl>{children}</dl>
    </div>
  )
}

export function LookFigure({
  label,
  under,
  children,
}: {
  label: string
  under?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="look-figure">
      <dt>{label}</dt>
      <dd>
        {children}
        {under && <LookUnder>{under}</LookUnder>}
      </dd>
    </div>
  )
}
