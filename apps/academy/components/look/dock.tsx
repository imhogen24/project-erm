import type { ReactNode } from "react"

import { FieldError } from "@imhogen/ui/components/ui/field"

// The buttons of a page that is filled in or decided as a whole, in view at its foot, with
// what became of the last press beside them.
export function LookDock({
  message,
  refusal,
  children,
}: {
  message?: string
  refusal?: string
  children: ReactNode
}) {
  return (
    <div className="look-dock">
      <div className="min-w-0 empty:hidden">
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
