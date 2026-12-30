import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// The shape of what is still being read: grey bars where its words will stand, as high as
// they are. It moves only for someone who does not ask for less motion.
export function LookGhost({ className }: { className?: string }) {
  return <span aria-hidden className={cn("look-ghost", className)} />
}

const WIDTHS = ["w-52", "w-40", "w-60", "w-44"]

// The rows of a list that is still being read, under the bar of its name.
export function LookGhostList({
  rows,
  hasFaces = false,
  isTitleHidden = false,
}: {
  rows: number
  hasFaces?: boolean
  isTitleHidden?: boolean
}) {
  return (
    <div aria-hidden className="look-block">
      {!isTitleHidden && (
        <div className="look-block-head">
          <LookGhost className="w-24" />
        </div>
      )}
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="look-ghost-row">
          {hasFaces && <LookGhost className="size-8 rounded-full" />}
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <LookGhost className={WIDTHS[index % WIDTHS.length]} />
            <LookGhost className="w-32" />
          </span>
          <LookGhost className="hidden w-24 md:block" />
          <LookGhost className="w-16" />
        </div>
      ))}
    </div>
  )
}

// Around a shape: a screen reader hears that the page is being read.
export function LookLoading({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="look-page look-loading">
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  )
}
