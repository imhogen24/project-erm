import {
  isApproved,
  phaseStateNames,
  versionName,
  type ShownPhaseState,
} from "@/lib/phase-state"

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

// The same with "Version 2" beside it, for an approved phase that was changed, and
// "Data changed" for one that used data which did.
export function PhaseStateLine({
  state,
  version,
  isMarked = false,
}: {
  state: ShownPhaseState
  version: number
  isMarked?: boolean
}) {
  const changed = isApproved(state) ? versionName(version) : undefined

  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <PhaseChip state={state} />
      {changed && (
        <span className="text-sm whitespace-nowrap text-muted-foreground">
          {changed}
        </span>
      )}
      {isMarked && (
        <span data-open className="status-chip whitespace-nowrap">
          Data changed
        </span>
      )}
    </span>
  )
}
