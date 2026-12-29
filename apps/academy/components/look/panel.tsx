import type { ComponentProps } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A surface of the app. `step` says how high it lies: 1 is a window on the page, 2 a panel
// in it, 3 one that lies over another.
export function LookPanel({
  step = 2,
  className,
  ...props
}: ComponentProps<"div"> & { step?: 1 | 2 | 3 }) {
  return (
    <div data-step={step} className={cn("look-panel", className)} {...props} />
  )
}

// A small row of a list, filled when it is the chosen one.
export function LookRow({
  isChosen = false,
  className,
  ...props
}: ComponentProps<"div"> & { isChosen?: boolean }) {
  return (
    <div
      data-chosen={isChosen}
      className={cn("look-row", className)}
      {...props}
    />
  )
}

// An icon and a word, fully round.
export function LookChip({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("look-chip", className)} {...props} />
}
