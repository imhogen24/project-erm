import type { JsonObject } from "@imhogen/engine/db/schema"

import { FAIL, PASS, safetyChecks, tests } from "@/workbooks/02F/rows"

// The sheet's measured results of TST-01 to TST-06.
const measured = [
  "94.2% avg",
  "168 kg/hr",
  "3.8% loss",
  "2.3 s",
  "75.1 dBA",
  "Minor drip @ lip",
]

// The sheet's sample, in which only TST-06 failed.
export const SHEET = { "TST-06": FAIL }

// S6 as it is saved: every safety check and test passed, but for those given by their
// ID with another result.
export const sampleTests = (
  results: Readonly<Record<string, string>> = SHEET
): JsonObject => ({
  safety: safetyChecks.map((row) => ({
    ...row,
    result: results[row.fitId] ?? PASS,
  })),
  tests: tests.map((row, index) => ({
    ...row,
    measured: measured[index]!,
    result: results[row.testId] ?? PASS,
  })),
})
