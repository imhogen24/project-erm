import { LookRing } from "@/components/look/ring"
import { isApproved, type ShownPhaseState } from "@/lib/phase-state"

// Every phase people work in has the same ring: it is a sign, not a measure.
const PARTLY = 0.4

// Where a phase stands, as the approved window draws it: empty until it opens, partly
// filled while people work in it, full with a tick once it is approved. A skipped one has
// a line through its ring. The state itself is said in words beside it.
export function PhaseRing({
  state,
  className,
}: {
  state: ShownPhaseState
  className?: string
}) {
  const isShut = state === "not_open" || state === "skipped"

  return (
    <LookRing
      part={isApproved(state) ? 1 : isShut ? 0 : PARTLY}
      isSkipped={state === "skipped"}
      className={className}
    />
  )
}
