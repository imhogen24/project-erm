import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { cn } from "@imhogen/ui/lib/utils"

// The row at the foot of a tool sheet: what the last action said, on the left,
// and the buttons on the right. Every tool puts its buttons here, so a person
// always looks in the same place.
export function SheetActions({
  message,
  children,
}: {
  message?: string
  children: ReactNode
}) {
  return (
    <div
      data-slot="sheet-actions"
      className="flex flex-col gap-3 border-t border-foreground/20 pt-6 @md:flex-row @md:items-center @md:justify-between"
    >
      {message && (
        <div data-slot="sheet-status" className="min-w-0">
          <p role="status" className="text-sm">
            {message}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-3 @md:flex-1 @md:flex-row @md:items-center @md:justify-end">
        {children}
      </div>
    </div>
  )
}

export function ActionButton({
  className,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      size="lg"
      className={cn("h-12 w-full shrink-0 px-8 text-base @md:w-fit", className)}
      {...props}
    />
  )
}
