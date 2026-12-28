import type { Gate } from "@/lib/gate"
import { parityChecks, parityUses } from "@/lib/parity-index"
import { thesisChecks } from "@/workbooks/thesis-checks"

// For development and tests, until the workbook's remaining screens are built. The
// stage that closes the route takes these checks and uses over in its gate.
export const unfinishedGate: Gate = {
  checks: [...parityChecks, ...thesisChecks],
  releases: [],
  signsFor: {},
  uses: parityUses,
}
