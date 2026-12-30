import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A grey bar where words are going to stand, as high as a line of them.
export const LookBar = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("look-bar", className)} />
)

// The shape of what is still being read. It stands still, and a screen reader hears one
// word of it.
export function LookWaiting({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  )
}

const widths = ["w-52", "w-40", "w-60", "w-44"]

// Rows of a list, as high as those that take their place. `hasUnder` is for rows with a
// second line under the name, and `sign` for what stands before it, such as a face.
export function LookRowsWaiting({
  title,
  rows = 4,
  hasUnder = false,
  sign,
}: {
  title?: string
  rows?: number
  hasUnder?: boolean
  sign?: ReactNode
}) {
  return (
    <LookWaiting>
      {title && (
        <div className="look-part-head">
          <h2 className="look-part-title">{title}</h2>
        </div>
      )}
      <div aria-hidden>
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="look-entry flex-nowrap! items-center!">
            {sign}
            <span className="flex min-w-0 flex-1 flex-col">
              <LookBar
                className={cn("max-w-full", widths[row % widths.length])}
              />
              {hasUnder && <LookBar className="w-32 max-w-full" />}
            </span>
            <LookBar className="w-16" />
          </div>
        ))}
      </div>
    </LookWaiting>
  )
}
