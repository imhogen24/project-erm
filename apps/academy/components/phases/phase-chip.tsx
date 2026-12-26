import { phaseStateNames, type ShownPhaseState } from "@/lib/phase-state"

// Sent back and In review are orange, as they need someone; the others are quiet.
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
      data-open={state === "sent_back" || state === "in_review"}
      className="status-chip w-fit"
    >
      {number === undefined ? "" : `P${number} `}
      {phaseStateNames[state]}
    </span>
  )
}
