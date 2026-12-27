import type { Gate } from "@/lib/gate"

import { HYPOTHESIS_RESULT, REFUTED } from "./verdicts"

// Only the result of the sample screen, for development and tests.
export const unfinishedGate: Gate = {
  checks: [],
  releases: [],
  signsFor: {},
  result: (records) =>
    records[HYPOTHESIS_RESULT]?.verdict === REFUTED
      ? { result: "disproved", found: REFUTED, screen: HYPOTHESIS_RESULT }
      : undefined,
}
