import type { PhaseResult } from "@/db/project-lists"
import type { Gate } from "@/lib/gate"

import {
  FEASIBILITY_RESULT,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "./verdicts"

const results = new Map<unknown, PhaseResult>([
  [NOT_FEASIBLE, "not_feasible"],
  [TOO_LITTLE_EVIDENCE, "not_enough_evidence"],
])

// Only the result of the sample screen, for development and tests.
export const unfinishedGate: Gate = {
  checks: [],
  releases: [],
  signsFor: {},
  result: (records) => {
    const verdict = records[FEASIBILITY_RESULT]?.verdict
    const result = results.get(verdict)

    return (
      result && { result, found: String(verdict), screen: FEASIBILITY_RESULT }
    )
  },
}
