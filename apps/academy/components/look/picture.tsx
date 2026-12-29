import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// A piece of the app as a picture: made of the app's own parts, and out of reach of the
// pointer, the keyboard and a screen reader. What it shows is said beside it, in the
// caption or in `says`.
export function LookPicture({
  says,
  className,
  children,
}: {
  // One sentence for a screen reader, where no caption tells it.
  says?: string
  className?: string
  children: ReactNode
}) {
  return (
    <>
      {says && <p className="sr-only">{says}</p>}
      <div aria-hidden inert className={cn("look-picture", className)}>
        {children}
      </div>
    </>
  )
}

// A window of the app that fades into the ground at its foot. `over` is a smaller panel
// that lies on its lower right corner.
export function LookWindow({
  over,
  className,
  children,
}: {
  over?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className="look-window">
      <div className="look-fade-foot">
        <div className={cn("look-window-body", className)}>{children}</div>
      </div>
      {over}
    </div>
  )
}
