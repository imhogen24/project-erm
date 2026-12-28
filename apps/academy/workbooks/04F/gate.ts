import type { Gate } from "@/lib/gate"
import { ANALYSIS_AND_NCR } from "@/lib/tool-id"

import { deviationsClosed, hypothesesJudged } from "./analysis-checks"
import { planApproved, planComplete } from "./plan-checks"
import { dataComplete, measuredExactly, testingCleared } from "./test-checks"
import { disprovedBy } from "./verdicts"

// The gate RG-6.
export const gate: Gate = {
  checks: [
    planComplete,
    planApproved,
    testingCleared,
    measuredExactly,
    dataComplete,
    hypothesesJudged,
    deviationsClosed,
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
    {
      id: "REL-04",
      deliverable: "Statistical Hypothesis & NCR Closure Log",
      owner: "AN",
    },
  ],
  signsFor: {
    DE: "DOE matrix and hypothesis trace",
    AN: "Uncertainty and analysis",
    TE: "Pre-test checks and raw data log",
  },
  result: (records) => {
    const found = disprovedBy(records)

    return found === undefined
      ? undefined
      : { result: "disproved", found, screen: ANALYSIS_AND_NCR }
  },
}
