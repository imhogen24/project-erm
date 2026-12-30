import type { ReactNode, Ref } from "react"

// News, a warning or a refusal that stays on the page until it is settled, with the one way
// on at its right.
export function LookMessage({
  tone,
  role = "status",
  id,
  ref,
  action,
  children,
}: {
  // Left out for something that asks for care. `error` for what failed, `quiet` for what
  // only says which work this is.
  tone?: "error" | "quiet"
  // `note` for one that was there from the start and is news to nobody.
  role?: "status" | "alert" | "note"
  // For what it describes, and for whoever brings it into view.
  id?: string
  ref?: Ref<HTMLDivElement>
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div
      ref={ref}
      id={id}
      role={role}
      data-tone={tone}
      className="note-panel look-message"
    >
      <div className="min-w-0">{children}</div>
      {action}
    </div>
  )
}
