import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A line of a page that is still being read, as wide as what will stand there.
export function LookBar({ className }: { className?: string }) {
  return <span aria-hidden className={cn("look-bar", className)} />
}

// A page's own shape while the rest of it is read, for the `fallback` of a `Suspense`
// below the check of access: its rows are as high as those that follow, so nothing jumps.
// A screen reader hears one word.
export function LookSkeleton({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("look-skeleton", className)}>
      <p role="status" className="sr-only">
        Loading…
      </p>
      {children}
    </div>
  )
}

// Rows of a list that is still being read.
export function LookSkeletonRows({
  count,
  className,
}: {
  count: number
  className?: string
}) {
  return (
    <div aria-hidden>
      {Array.from({ length: count }, (_, row) => (
        <div key={row} className={cn("look-item", className)}>
          <LookBar className="size-3.5 rounded-full" />
          <LookBar className={row % 2 === 0 ? "w-44" : "w-32"} />
          <LookBar className="ml-auto w-20" />
        </div>
      ))}
    </div>
  )
}
