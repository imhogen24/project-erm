import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { LookPanel } from "@/components/look/panel"

// The first thing on Overview and on a phase's page, the one panel with the page's light: a
// dial, what it comes to in words, and under them the rows and buttons of what is next.
export function LookDialPanel({
  id,
  label,
  headline,
  says,
  dial,
  className,
  children,
}: {
  // For a link that leads to it, and to take the focus.
  id?: string
  // What it is read out as.
  label: string
  headline: string
  says?: ReactNode
  dial?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <LookPanel
      step={3}
      id={id}
      tabIndex={id === undefined ? undefined : -1}
      role="region"
      aria-label={label}
      className={cn(
        "look-next look-gate-panel @container outline-none",
        className
      )}
    >
      <div className="look-gate-body" data-dial={Boolean(dial)}>
        {dial}
        <div className="look-gate-words">
          <h2 className="look-gate-headline">{headline}</h2>
          {says && <div className="look-gate-says">{says}</div>}
        </div>
        <div className="look-gate-rest">{children}</div>
      </div>
    </LookPanel>
  )
}
