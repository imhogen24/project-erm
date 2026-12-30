"use client"

import type { ComponentProps, ReactNode } from "react"

import { SheetContent, SheetTitle } from "@imhogen/ui/components/ui/sheet"
import { cn } from "@imhogen/ui/lib/utils"

// A panel that comes over the page from the right. It floats a little off the edges of the
// window, and fills a phone.
export const LookDrawer = ({
  className,
  ...props
}: ComponentProps<typeof SheetContent>) => (
  <SheetContent
    side="right"
    aria-describedby={undefined}
    className={cn("look-drawer gap-0", className)}
    {...props}
  />
)

// The one bar at its top, with the button that closes it at the right. While something is
// open in the panel, `back` stands in the place of its name, which is then only read out:
// by this bar, or by the panel itself where the bar is part of what is open.
export function LookDrawerBar({
  title,
  back,
  children,
}: {
  title?: string
  back?: ReactNode
  // At the right, such as how saving goes.
  children?: ReactNode
}) {
  return (
    <div className="look-drawer-bar">
      {title && (
        <SheetTitle className={back ? "sr-only" : "min-w-0"}>
          {title}
        </SheetTitle>
      )}
      {back}
      {children}
    </div>
  )
}
