import { picksOf } from "@imhogen/engine/fields/multi-pick"

import { allProblems, tableOf, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { textIn } from "@/lib/proto-kit"
import { isRowStarted } from "@/lib/started-rows"
import { PRE_TRIAL, PROOF_AND_BOUNDARY, RIG_AND_BOM } from "@/lib/tool-id"
import { POC_BUDGET_NOT_SET, totalWithin } from "@/lib/total-within"

import { rowStates, settledCheck, type RegisterTable } from "../settled-tables"
import { inspections, NAMED_DOMAINS } from "./pre-trial-tables"
import { boundaries, criteria } from "./proof-tables"
import { architecture, parts } from "./rig-tables"
import { pocCostOf } from "./rig-values"
import {
  clearedText,
  inspectionProblem,
  inspectionStates,
  unsettledProblem,
} from "./trial-clearance"

// Every row of a table settled, as settledCheck has it, which names the rows also while
// too few are complete.
function eachSettled(
  table: RegisterTable,
  check: Pick<GateCheck, "id" | "check" | "screen" | "alsoScreens">
): GateCheck {
  const settled = settledCheck({ ...check, tables: [table] })

  return {
    ...settled,
    run: (work) => ({
      found: settled.run(work).found,
      ...unsettledProblem(
        table,
        rowStates(table, work.records[check.screen], work.records),
        "Not settled yet"
      ),
    }),
  }
}

const scopeLocked = eachSettled(boundaries, {
  id: "CHK-01",
  check: "Scope locked",
  screen: PROOF_AND_BOUNDARY,
})

const criteriaLocked = eachSettled(criteria, {
  id: "CHK-02",
  check: "Demonstration criteria locked",
  screen: PROOF_AND_BOUNDARY,
})

const subsystemsReady = eachSettled(architecture, {
  id: "CHK-03",
  check: "Rig architecture ready",
  screen: RIG_AND_BOM,
  alsoScreens: [PROOF_AND_BOUNDARY],
})

const architectureReady: GateCheck = {
  ...subsystemsReady,
  needed: (limits) =>
    `${subsystemsReady.needed(limits)}, and every criterion shown by one`,
  run: (work) => {
    const { found, ...settled } = subsystemsReady.run(work)

    const shown = new Set(
      tableOf(work.records[RIG_AND_BOM], architecture.field.key).flatMap(
        (row) => picksOf(textIn(row, "criteria"))
      )
    )

    const notShown = tableOf(
      work.records[PROOF_AND_BOUNDARY],
      criteria.field.key
    ).flatMap((row) => {
      const id = textIn(row, "id")

      return isRowStarted(criteria.field, row) && !shown.has(id) ? [id] : []
    })

    return {
      found,
      ...allProblems(settled, namedProblem("No subsystem shows", notShown)),
    }
  },
}

const partsProcured = eachSettled(parts, {
  id: "CHK-04",
  check: "Every part in the workshop",
  screen: RIG_AND_BOM,
})

const costWithinCap = totalWithin({
  id: "CHK-05",
  check: "PoC cost within its budget cap",
  screen: RIG_AND_BOM,
  limit: "max_poc_budget",
  total: pocCostOf,
  empty: "No item has a cost yet.",
  called: "the cap",
  notSet: POC_BUDGET_NOT_SET,
  over: (total, by) => `The rig costs ${total}, ${by} over the PoC budget.`,
})

const inspectionPassed: GateCheck = {
  id: "CHK-06",
  check: "Safety inspection passed",
  screen: PRE_TRIAL,
  limits: [],
  needed: () =>
    `At least ${inspections.least} inspections, all Cleared, and one for each of the ${NAMED_DOMAINS.length} named domains`,
  run: ({ records }) => ({
    found: clearedText(inspectionStates(records[PRE_TRIAL])),
    ...inspectionProblem(records[PRE_TRIAL]),
  }),
}

// For development and tests, until the trials and the evaluation are built. The stage that
// builds them takes these checks and release rows over in its gate. None of the checks may
// still fail in a thesis-only pass: they are about safety and the build.
export const unfinishedGate: Gate = {
  checks: [
    scopeLocked,
    criteriaLocked,
    architectureReady,
    partsProcured,
    costWithinCap,
    inspectionPassed,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P7.1 Breadboard Boundary & Demo Criteria (D080–D083)",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P7.2 Minimum Arch, PoC BOM & Schematic (D084–D087)",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P7.3 Pre-Trial Inspection & Safety Record",
      owner: "TE",
    },
  ],
  signsFor: {},
}
