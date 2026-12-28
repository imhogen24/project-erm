import {
  deviationsOf,
  differenceProblem,
  idsOf,
  safetyChecksOf,
  tooFew,
} from "@/lib/build-safety"
import { changeOrdersOf, testsWithoutOrder } from "@/lib/change-orders"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { buildHoursOf, kitCostOf, kitsOf, stepsOf } from "@/lib/proto-kit"
import { failedPrototypeTests, prototypeTestsOf } from "@/lib/prototype-tests"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import {
  BUILD_HOURS_NOT_SET,
  PROTOTYPE_BUDGET_NOT_SET,
  totalWithin,
} from "@/lib/total-within"

import { LEAST, PASS } from "./lists"

const kitCostWithinCap: GateCheck = totalWithin({
  id: "G-6.1",
  check: "Prototype cost is within its budget cap",
  screen: PROTO_KIT,
  limit: "prototype_budget_cap",
  total: kitCostOf,
  empty: "No kit is complete yet.",
  called: "the cap",
  notSet: PROTOTYPE_BUDGET_NOT_SET,
  over: (total, by) =>
    `The kits cost ${total}, ${by} over the prototype budget cap.`,
})

// How many rows pass, too few of them first, then those that do not.
const eachPasses = (
  rows: readonly { id: string }[],
  passes: readonly boolean[],
  { least, what, says }: { least: number; what: string; says: string }
) => ({
  found: `${passes.filter(Boolean).length} of ${rows.length}`,
  ...allProblems(
    tooFew(rows.length, least, what),
    namedProblem(says, idsOf(rows.filter((_, index) => !passes[index])))
  ),
})

const kitsReady: GateCheck = {
  id: "G-6.2",
  check: "Every kit certified and in the workshop",
  screen: PROTO_KIT,
  limits: [],
  needed: () =>
    `At least ${LEAST.kits} kits, each complete, on Yes and on Kitted`,
  run: ({ records }) => {
    const kits = kitsOf(records[PROTO_KIT])

    return eachPasses(
      kits,
      kits.map(({ isReady }) => isReady),
      { least: LEAST.kits, what: "kits", says: "Not ready" }
    )
  },
}

const stepsDone: GateCheck = {
  id: "G-6.3",
  check: "Every build step complete",
  screen: PROTO_KIT,
  limits: [],
  needed: () =>
    `At least ${LEAST.steps} steps, each complete with its files ready`,
  run: ({ records }) => {
    const steps = stepsOf(records[PROTO_KIT])

    return eachPasses(
      steps,
      steps.map(({ isDone }) => isDone),
      { least: LEAST.steps, what: "steps", says: "Not complete" }
    )
  },
}

const hoursWithinMaximum: GateCheck = totalWithin({
  id: "G-6.4",
  check: "Build hours are within the maximum",
  screen: PROTO_KIT,
  limit: "max_build_hours",
  total: buildHoursOf,
  empty: "No build step is filled in completely yet.",
  called: "the maximum",
  notSet: BUILD_HOURS_NOT_SET,
  over: (total, by) =>
    `The build took ${total}, ${by} over the maximum. Ask your supervisor to raise it.`,
})

const deviationsClosed: GateCheck = {
  id: "G-6.5",
  check: "Every deviation closed",
  screen: BUILD_SAFETY,
  limits: [],
  needed: () => "The question answered, and every deviation closed",
  run: ({ records }) => {
    const payload = records[BUILD_SAFETY]
    const deviations = deviationsOf(payload)
    const open = deviations.filter(({ isClosed }) => !isClosed)

    return {
      found:
        deviations.length === 0
          ? "None"
          : `${deviations.length - open.length} of ${deviations.length}`,
      ...allProblems(
        namedProblem("Not closed", idsOf(open)),
        differenceProblem(payload)
      ),
    }
  },
}

const safetyPassed: GateCheck = {
  id: "G-6.6",
  check: "Every safety check passed",
  screen: BUILD_SAFETY,
  limits: [],
  needed: () => `At least ${LEAST.checks} checks, each Cleared`,
  run: ({ records }) => {
    const checks = safetyChecksOf(records[BUILD_SAFETY])

    return eachPasses(
      checks,
      checks.map(({ isCleared }) => isCleared),
      { least: LEAST.checks, what: "checks", says: "Not passed" }
    )
  },
}

const testsReported: GateCheck = {
  id: "G-6.7",
  check: "Every test reported",
  screen: TEST_VS_SPEC,
  limits: [],
  needed: () => `At least ${LEAST.tests} tests, each complete and none Pending`,
  run: ({ records }) => {
    const tests = prototypeTestsOf(records[TEST_VS_SPEC])

    return eachPasses(
      tests,
      tests.map(({ isReported }) => isReported),
      { least: LEAST.tests, what: "tests", says: "Not reported" }
    )
  },
}

const testsPassed: GateCheck = {
  id: "G-6.8",
  check: "Every test passed",
  screen: TEST_VS_SPEC,
  limits: [],
  mayStillFail: true,
  needed: () => "Every test on Pass",
  run: ({ records }) => {
    const tests = prototypeTestsOf(records[TEST_VS_SPEC])

    return eachPasses(
      tests,
      tests.map(({ result }) => result === PASS),
      { least: LEAST.tests, what: "tests", says: "Not passed" }
    )
  },
}

const failuresRepaired: GateCheck = {
  id: "G-6.9",
  check: "Failed tests repaired",
  screen: TEST_VS_SPEC,
  alsoScreens: [BUILD_SAFETY],
  limits: [],
  mayStillFail: true,
  needed: () => "A change order for every test on Fail, and none of them open",
  run: ({ records }) => {
    const waiting = changeOrdersOf(records).filter(
      ({ waitsForTest }) => waitsForTest
    )

    return {
      found: `${waiting.length} open`,
      ...allProblems(
        namedProblem("Not closed", idsOf(waiting)),
        namedProblem("No change order for", idsOf(testsWithoutOrder(records)))
      ),
    }
  },
}

// Everything but the orders that wait for a failed test, which G-6.9 names. These are
// about the build or its safety, so no pass is given while one is open.
const otherOrdersClosed: GateCheck = {
  id: "G-6.10",
  check: "Every other change order closed",
  screen: TEST_VS_SPEC,
  alsoScreens: [BUILD_SAFETY],
  limits: [],
  needed: () => "Every change order that waits for no failed test, closed",
  run: ({ records }) => {
    const orders = changeOrdersOf(records).filter(
      ({ waitsForTest }) => !waitsForTest
    )

    return orders.length === 0
      ? { found: "None" }
      : eachPasses(
          orders,
          orders.map(({ isClosed }) => isClosed),
          { least: 0, what: "change orders", says: "Not closed" }
        )
  },
}

// The gate AG-6 at the end of P6, from the tab AG-6 Gate Sign-Off of 02F.
export const gate: Gate = {
  checks: [
    kitCostWithinCap,
    kitsReady,
    stepsDone,
    hoursWithinMaximum,
    deviationsClosed,
    safetyPassed,
    testsReported,
    testsPassed,
    failuresRepaired,
    otherOrdersClosed,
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
    {
      id: "REL-03",
      deliverable: "Functional Test Data & Trial Report",
      owner: "TE",
    },
    {
      id: "REL-04",
      deliverable: "Updated Rev B CAD & Drawing Redline Pack",
      owner: "CA",
    },
    // Prepared by the team. The supervisor's signature on it is the approval.
    {
      id: "REL-05",
      deliverable:
        "Prototype Evaluation Report (D187), ready for the supervisor",
      owner: "TE",
    },
  ],
  signsFor: {
    PL: "Build traveler, safety checks and evaluation report",
    CA: "Deviations and Rev B drawings",
    TE: "Tests against the specification, and trials",
  },
  failedTests: ({ records }) => failedPrototypeTests(records[TEST_VS_SPEC]),
}
