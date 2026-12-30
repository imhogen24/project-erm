import type { ReactNode } from "react"

// News, a warning or a refusal that stays on the page until it is settled, with the one way
// on at its right.
export function LookMessage({
  tone,
  role = "status",
  action,
  children,
}: {
  // Left out for something that asks for care. `error` for what failed, `quiet` for what
  // only says which work this is.
  tone?: "error" | "quiet"
  role?: "status" | "alert"
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div role={role} data-tone={tone} className="note-panel look-message">
      <div className="min-w-0">{children}</div>
      {action}
    </div>
  )
}
