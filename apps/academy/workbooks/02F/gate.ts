import type { JsonObject } from "@imhogen/engine/db/schema"

import {
  deviationsOf,
  idsOf,
  isDifferenceSaid,
  safetyChecksOf,
  SAY_WHETHER,
  tooFew,
} from "@/lib/build-safety"
import { NOT_RUN } from "@/lib/failed-tests"
import {
  allProblems,
  tableOf,
  type Gate,
  type GateCheck,
  type GateWork,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { buildHoursOf, kitCostOf, kitsOf, stepsOf } from "@/lib/proto-kit"
import { BUILD_SAFETY, PROTO_KIT } from "@/lib/tool-id"
import {
  BUILD_HOURS_NOT_SET,
  PROTOTYPE_BUDGET_NOT_SET,
  totalWithin,
} from "@/lib/total-within"

import { FAIL, LEAST, PASS } from "./lists"
import { PROTOTYPE_TESTS, tests } from "./rows"

// Each fixed row of a table of the sample screen, with what was typed in it.
const answered = <Row>(
  { records }: Pick<GateWork, "records">,
  table: "tests",
  rows: readonly Row[]
): { row: Row; typed: JsonObject }[] => {
  const typed = tableOf(records[PROTOTYPE_TESTS], table)

  return rows.map((row, index) => ({ row, typed: typed[index] ?? {} }))
}

const passed = (ids: readonly string[], failing: readonly string[]) => ({
  found: `${ids.length - failing.length} of ${ids.length}`,
  ...namedProblem("Not passed", failing),
})

const testIds = tests.map(({ testId }) => testId)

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
        isDifferenceSaid(payload) ? {} : { problem: SAY_WHETHER }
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

// For development and tests, until the workbook's own screens are built. A measured
// result may be empty: the test then reads only that it failed.
export const unfinishedGate: Gate = {
  checks: [
    kitCostWithinCap,
    kitsReady,
    stepsDone,
    hoursWithinMaximum,
    deviationsClosed,
    safetyPassed,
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
