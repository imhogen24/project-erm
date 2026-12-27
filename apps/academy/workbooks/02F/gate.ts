import type { JsonObject } from "@imhogen/engine/db/schema"

import { NOT_RUN } from "@/lib/failed-tests"
import { tableOf, type Gate, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"

import { FAIL, PASS, PROTOTYPE_TESTS, safetyChecks, tests } from "./rows"

// Each fixed row of a table of the sample screen, with what was typed in it.
const answered = <Row>(
  { records }: Pick<GateWork, "records">,
  table: "safety" | "tests",
  rows: readonly Row[]
): { row: Row; typed: JsonObject }[] => {
  const typed = tableOf(records[PROTOTYPE_TESTS], table)

  return rows.map((row, index) => ({ row, typed: typed[index] ?? {} }))
}

const passed = (ids: readonly string[], failing: readonly string[]) => ({
  found: `${ids.length - failing.length} of ${ids.length}`,
  ...namedProblem("Not passed", failing),
})

const safetyIds = safetyChecks.map(({ fitId }) => fitId)

const testIds = tests.map(({ testId }) => testId)

// For development and tests, until the workbook's own screens are built. A measured
// result may be empty: the test then reads only that it failed.
export const unfinishedGate: Gate = {
  checks: [
    {
      id: "C-1",
      check: "Every safety check passed",
      screen: PROTOTYPE_TESTS,
      limits: [],
      needed: () => `${safetyIds.length} of ${safetyIds.length}`,
      run: (work) =>
        passed(
          safetyIds,
          answered(work, "safety", safetyChecks).flatMap(({ row, typed }) =>
            typed.result === PASS ? [] : [row.fitId]
          )
        ),
    },
    {
      id: "C-2",
      check: "Every test passed",
      screen: PROTOTYPE_TESTS,
      limits: [],
      mayStillFail: true,
      needed: () => `${testIds.length} of ${testIds.length}`,
      run: (work) =>
        passed(
          testIds,
          answered(work, "tests", tests).flatMap(({ row, typed }) =>
            typed.result === PASS ? [] : [row.testId]
          )
        ),
    },
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "Prototype Build Traveler & Material Certs",
      owner: "TE",
    },
    {
      id: "REL-02",
      deliverable: "Assembly Deviation & Pre-Test Safety Audit",
      owner: "TE",
    },
  ],
  signsFor: {},
  failedTests: (work) =>
    answered(work, "tests", tests).flatMap(({ row, typed }) =>
      typed.result === FAIL || typed.result === NOT_RUN
        ? [
            {
              id: row.testId,
              name: row.metric,
              kind: row.kind,
              needed: row.limit,
              ...(typed.result === FAIL && {
                found: String(typed.measured ?? "").trim() || "Failed",
              }),
              screen: PROTOTYPE_TESTS,
            },
          ]
        : []
    ),
}
