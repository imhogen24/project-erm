import type { Gate } from "@/lib/gate"

import { planApproved, planComplete } from "./plan-checks"
import { dataComplete, measuredExactly, testingCleared } from "./test-checks"
import { HYPOTHESIS_RESULT, REFUTED } from "./verdicts"

// What is built of the gate RG-6, with the result of the sample screen, for development
// and tests.
export const unfinishedGate: Gate = {
  checks: [
    planComplete,
    planApproved,
    testingCleared,
    measuredExactly,
    dataComplete,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "Approved DOE Matrix & Run Plan (D073)",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "ISO 17025 Calibration & Uncertainty Budget",
      owner: "TE",
    },
    {
      id: "REL-03",
      deliverable: "Verified Raw Experimental Dataset",
      owner: "TE",
    },
  ],
  signsFor: {},
  result: (records) =>
    records[HYPOTHESIS_RESULT]?.verdict === REFUTED
      ? { result: "disproved", found: REFUTED, screen: HYPOTHESIS_RESULT }
      : undefined,
}
