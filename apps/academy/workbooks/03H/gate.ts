import type { Gate } from "@/lib/gate"
import { tagParityChecks, tagParityUses } from "@/lib/tag-parity"
import { thesisChecks } from "@/workbooks/thesis-checks"

// For development and tests, until the workbook's remaining screen is built. The stage
// that closes the route takes these checks and uses over in its gate.
export const unfinishedGate: Gate = {
  checks: [...tagParityChecks, ...thesisChecks],
  releases: [],
  signsFor: {},
  uses: tagParityUses,
}
