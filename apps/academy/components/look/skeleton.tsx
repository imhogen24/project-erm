import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A line of a page that is still being read.
export function LookBar({ className }: { className?: string }) {
  return <span aria-hidden className={cn("look-bar-line", className)} />
}

// The shape of a page's body while it is read, for the `fallback` of a `Suspense` under
// the check of access. The page's name stands above it from the start and never moves. The
// shape holds no words, and goes as a whole when the body is there, so nothing that
// somebody could be reading jumps. A screen reader hears one word.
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

// A group of rows, as many as there will be where the page knows it.
export function LookSkeletonRows({ count }: { count: number }) {
  return (
    <div aria-hidden>
      <LookBar className="mb-3 ml-2 w-24" />
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="look-item">
          <LookBar className="size-3.5 rounded-full" />
          <LookBar className={index % 3 === 1 ? "w-2/5" : "w-1/3"} />
          <LookBar className="ml-auto w-14" />
        </div>
      ))}
    </div>
  )
}
