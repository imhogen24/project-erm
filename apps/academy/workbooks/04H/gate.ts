import type { Gate } from "@/lib/gate"
import { thesisChecks } from "@/workbooks/thesis-checks"

// For development and tests, until the workbook's own screens are built. The stage that
// closes the route takes these checks over in its gate.
export const unfinishedGate: Gate = {
  checks: thesisChecks,
  releases: [],
  signsFor: {},
}
