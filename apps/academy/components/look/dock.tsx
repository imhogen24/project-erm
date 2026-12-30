import type { ReactNode } from "react"

import { FieldError } from "@imhogen/ui/components/ui/field"

// The buttons of a page that is filled in or decided as a whole, in view at its foot, with
// what became of the last press beside them, or what they are pressed on.
export function LookDock({
  label,
  says,
  message,
  refusal,
  children,
}: {
  // For a reader to find it as a region of that name.
  label?: string
  says?: ReactNode
  message?: string
  refusal?: string
  children: ReactNode
}) {
  return (
    <div role={label && "region"} aria-label={label} className="look-dock">
      <div className="min-w-0 empty:hidden">
        {says}
        {refusal && (
          <FieldError role="alert" className="text-sm">
            {refusal}
          </FieldError>
        )}
        <p role="status" className="empty:hidden">
          {message}
        </p>
      </div>
      <div className="look-dock-buttons">{children}</div>
    </div>
  )
}
