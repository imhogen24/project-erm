import { LookChip } from "@/components/look/panel"
import { LookState } from "@/components/look/state"
import {
  isApproved,
  versionName,
  type ShownPhaseState,
} from "@/lib/phase-state"

type Facts = {
  state: ShownPhaseState
  version: number
  // It used data that changed since.
  isMarked?: boolean
}

// What stands beside the state of a phase and is none itself: "Version 2" for an approved one
// that was changed, and "Data changed" for one that used data which did.
export function PhaseFacts({ state, version, isMarked = false }: Facts) {
  const changed = isApproved(state) ? versionName(version) : undefined

  return (
    <>
      {changed && <LookChip>{changed}</LookChip>}
      {isMarked && <LookChip>Data changed</LookChip>}
    </>
  )
}

// The state of a phase in the head of a page: its ring, its word, and those facts.
export function PhaseStateLine(props: Facts) {
  return (
    <span className="look-facts">
      <LookState kind="phase" is={props.state} />
      <PhaseFacts {...props} />
    </span>
  )
}
