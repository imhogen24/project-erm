import type { GateWork } from "@/lib/gate"
import { startingLimits } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  MORPH_MATRIX,
  ORGANS,
} from "@/lib/tool-id"

// What a screen's sums and rules read beside its own answers: those of other screens of
// its phase, by their IDs, and the project's limits. The server reads both for the page
// (server/phases/read-around.ts): those of now, those an approval kept, or those of an
// earlier version.
export type Around = GateWork

export const nothingAround: Around = { records: {}, limits: startingLimits }

// The other screens each screen reads.
export const readsAround: ReadonlyMap<string, readonly string[]> = new Map([
  [CONCEPT_SYNTHESIS, [MORPH_MATRIX]],
  [BELIEVE_AND_PUGH, [CONCEPT_SYNTHESIS]],
  [ORGANS, [CONCEPT_SYNTHESIS, BELIEVE_AND_PUGH]],
])
