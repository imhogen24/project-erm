import type { ReactNode } from "react"

import { FieldError } from "@imhogen/ui/components/ui/field"

// The buttons of a page that is filled in or decided as a whole, in view at its foot, with
// what became of the last press beside them, or what they are pressed on. The place of that
// message is always there for a screen reader, which reads out only what changes in a place it
// knows. With nothing to say it takes no room.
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
      <div className={says || message || refusal ? "min-w-0" : "sr-only"}>
        {says}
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
