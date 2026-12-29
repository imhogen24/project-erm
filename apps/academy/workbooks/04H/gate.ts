import type { Gate } from "@/lib/gate"
import { researchParityChecks, researchParityUses } from "@/lib/research-parity"
import { thesisChecks } from "@/workbooks/thesis-checks"

// For development and tests, until every screen of the workbook is built. The stage that
// closes the route takes these checks over in its gate.
export const unfinishedGate: Gate = {
  checks: [...researchParityChecks, ...thesisChecks],
  releases: [],
  signsFor: {},
  uses: researchParityUses,
}
