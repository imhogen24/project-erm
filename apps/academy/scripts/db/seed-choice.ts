import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { OPEN_CRITICAL } from "@/workbooks/04E/risk-tables"

import { sampleCriteria } from "./seed-benchmark"
import { sampleRiskAndDecision, sampleSubsystems } from "./seed-feasibility"
import { sampleSensitivity } from "./seed-mcda"

// The answers of the sheet, changed so that the AI helper has something to point out on
// 04D and 04E. For the sample of RDP-494 and the tests of its rules.

// The rows of a table with other answers in some, by their place.
const withRows = (
  values: JsonObject,
  table: string,
  changes: Readonly<Record<number, JsonObject>>
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row, index) => ({
    ...row,
    ...changes[index],
  })),
})

const WEIGHTS = [5, 25, 10, 40, 10, 10]

export const closeCriteria = withRows(
  withRows(
    sampleCriteria,
    "criteria",
    Object.fromEntries(WEIGHTS.map((weight, index) => [index, { weight }]))
  ),
  "criteria",
  { 4: { name: "Cost to Buy and Install" } }
)

export const closeSensitivity: JsonObject = {
  ...sampleSensitivity,
  scenarios: [
    { name: "Renewable Focus", more: "CRT-02", less: "CRT-04" },
    { name: "Energy-Efficiency Focus", more: "CRT-01", less: "CRT-05" },
    { name: "24/7 Ops Focus", more: "CRT-06", less: "CRT-02" },
  ],
}

export const unreadySubsystems = withRows(
  withRows(sampleSubsystems, "subsystems", { 1: { path: "COTS Verified" } }),
  "gaps",
  { 1: { activity: "Ask the supplier for a brochure" } }
)

export const criticalRisks = withRows(sampleRiskAndDecision, "risks", {
  0: { status: OPEN_CRITICAL },
  2: { mitigation: "Operators will watch the hopper" },
})
