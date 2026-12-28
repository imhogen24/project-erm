import type { Gate } from "@/lib/gate"

import { planApproved, planComplete } from "./plan-checks"
import { HYPOTHESIS_RESULT, REFUTED } from "./verdicts"

// What is built of the gate RG-6, with the result of the sample screen, for development
// and tests.
export const unfinishedGate: Gate = {
  checks: [planComplete, planApproved],
  releases: [
    {
      id: "REL-01",
      deliverable: "Approved DOE Matrix & Run Plan (D073)",
      owner: "DE",
    },
  ],
  signsFor: {},
  result: (records) =>
    records[HYPOTHESIS_RESULT]?.verdict === REFUTED
      ? { result: "disproved", found: REFUTED, screen: HYPOTHESIS_RESULT }
      : undefined,
}
