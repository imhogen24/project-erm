import type { ReactNode } from "react"

import { FieldError } from "@imhogen/ui/components/ui/field"

// The buttons of a page that is filled in or decided as a whole, in view at its foot, with
// what became of the last press beside them. The place of that message is always there for a
// screen reader, which reads out only what changes in a place it knows. Without a message it
// takes no room.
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
      <div className={message || refusal ? "min-w-0" : "sr-only"}>
        {refusal && (
          <FieldError role="alert" className="text-sm">
            {refusal}
          </FieldError>
        )}
        <p role="status">{message}</p>
      </div>
      <div className="look-dock-buttons">{children}</div>
    </div>
  )
}
