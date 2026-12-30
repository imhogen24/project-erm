import { phaseStateNames, type ShownPhaseState } from "@/lib/phase-state"

const NEEDS_SOMEONE: readonly ShownPhaseState[] = [
  "sent_back",
  "in_review",
  "open_for_change",
]

// Sent back, In review and Open for a change are orange, as they need someone; the
// others are quiet.
// With its number it names the phase too, such as "P1 In review".
export function PhaseChip({
  state,
  number,
}: {
  state: ShownPhaseState
  number?: number
}) {
  return (
    <span
      data-open={NEEDS_SOMEONE.includes(state)}
      className="status-chip w-fit whitespace-nowrap"
    >
      {number === undefined ? "" : `P${number} `}
      {phaseStateNames[state]}
    </span>
  )
}
