import { LookRing } from "@/components/look/ring"
import type { MinutesLine } from "@/lib/minutes/shown"

const parts: Record<MinutesLine["state"], number> = {
  draft: 0.3,
  finalized: 0.7,
  approved: 1,
}

// How far a set of minutes is, as a small ring. The word for it always stands beside it, and
// only one that is approved is lit: a draft and a finalized one are in grey.
export const MinutesRing = ({ state }: { state: MinutesLine["state"] }) => (
  <span className="look-ring-quiet" data-done={state === "approved"}>
    <LookRing part={parts[state]} />
  </span>
)
