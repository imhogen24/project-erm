import { CheckIcon, LockSimpleIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import type { ShownPhaseState } from "@/lib/phase-state"

// Where a phase of the sample stands: the app's chip, with a tick once it is approved
// and a small lock until it opens.
export function StatusChip({
  state,
  children,
}: {
  state: ShownPhaseState
  children: ReactNode
}) {
  return (
    <span className="status-chip w-fit">
      {state === "approved" && (
        <CheckIcon weight="bold" className="size-3.5 text-primary" />
      )}
      {state === "not_open" && <LockSimpleIcon className="size-3.5" />}
      {children}
    </span>
  )
}
