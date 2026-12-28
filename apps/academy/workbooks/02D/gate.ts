import { factorText } from "@/lib/calculations"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { MOST_NAMED, namedProblem } from "@/lib/named-problem"
import {
  limitOf,
  NOT_SET,
  withUnit,
  type LimitKey,
  type LimitsNow,
} from "@/lib/project-limits"
import {
  caseResultsOf,
  closedText,
  hotspotsOf,
  isMaterialReady,
  loadCaseStates,
  lowestFactorOf,
  materialStates,
  passedText,
  type CaseResult,
} from "@/lib/simulation"
import { FEA_RESULTS, VV_CHARTER } from "@/lib/tool-id"

import { LEAST } from "./lists"

// "5 of 6 load cases."
const tooFew = (count: number, least: number, what: string) =>
  count < least ? { problem: `${count} of ${least} ${what}.` } : {}

const idsOf = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

const limitText = (key: LimitKey, limits: LimitsNow) => {
  const value = limits[key]

  return value === null ? NOT_SET : withUnit(limitOf(key), value)
}

const materialsLocked: GateCheck = {
  id: "G-4.1",
  check: "Materials locked",
  screen: VV_CHARTER,
  limits: ["min_safety_factor"],
  needed: (limits) =>
    `At least ${LEAST.materials}, all locked. Target factor at least ${limitText("min_safety_factor", limits)}`,
  run: (work) => {
    const materials = materialStates(work)

    return {
      found: `${materials.filter(isMaterialReady).length} of ${materials.length}`,
      ...allProblems(
        tooFew(materials.length, LEAST.materials, "materials"),
        namedProblem(
          "Not locked",
          idsOf(materials.filter(({ isLocked }) => !isLocked))
        ),
        namedProblem(
          `Target factor below ${limitText("min_safety_factor", work.limits)}`,
          idsOf(materials.filter(({ isTargetLow }) => isTargetLow))
        )
      ),
    }
  },
}

const loadCasesReady: GateCheck = {
  id: "G-4.2",
  check: "Load cases set up",
  screen: VV_CHARTER,
  limits: [],
  needed: () =>
    `At least ${LEAST.cases}, all de-featured with BCs locked, one or more with Modal or Harmonic`,
  run: ({ records }) => {
    const cases = loadCaseStates(records)

    const open = cases.filter(
      ({ isDeFeatured, isLocked }) => !isDeFeatured || !isLocked
    )

    return {
      found: `${cases.length - open.length} of ${cases.length}`,
      ...allProblems(
        tooFew(cases.length, LEAST.cases, "load cases"),
        namedProblem("Not ready", idsOf(open)),
        cases.some(({ vibrates }) => vibrates)
          ? {}
          : {
              problem:
                "No case checks vibration. Pick Modal or Harmonic for at least one.",
            }
      ),
    }
  },
}

// What is wrong with the first five that fail, and how many more there are.
function failedCases(cases: readonly CaseResult[]): { problem?: string } {
  const failed = cases.filter(({ passed }) => passed === false)
  const more = failed.length - MOST_NAMED

  const said = failed
    .slice(0, MOST_NAMED)
    .flatMap(({ reasons }) => reasons)
    .join(". ")

  return failed.length === 0
    ? {}
    : { problem: `${said}${more > 0 ? ` and ${more} more` : ""}.` }
}

const resultsPass: GateCheck = {
  id: "G-4.5",
  check: "Simulation results within the limits",
  screen: FEA_RESULTS,
  alsoScreens: [VV_CHARTER],
  limits: ["min_safety_factor", "min_first_mode"],
  needed: (limits) =>
    `At least ${LEAST.cases}, all pass. Safety factor at least ${limitText("min_safety_factor", limits)}, first mode at least ${limitText("min_first_mode", limits)}`,
  run: (work) => {
    const cases = caseResultsOf(work)
    const lowest = lowestFactorOf(cases)

    return {
      found: `${passedText(cases)}${lowest === undefined ? "" : `, lowest FoS ${factorText(lowest)}`}`,
      ...allProblems(
        tooFew(cases.length, LEAST.cases, "load cases"),
        failedCases(cases),
        namedProblem(
          "Not complete",
          idsOf(cases.filter(({ passed }) => passed === undefined))
        )
      ),
    }
  },
}

const hotspotsClosed: GateCheck = {
  id: "G-4.6",
  check: "Hotspots closed",
  screen: FEA_RESULTS,
  alsoScreens: [VV_CHARTER],
  limits: [],
  needed: () => `At least ${LEAST.hotspots}, all closed on a case that passes`,
  run: (work) => {
    const hotspots = hotspotsOf(work)

    return {
      found: closedText(hotspots),
      ...allProblems(
        tooFew(hotspots.length, LEAST.hotspots, "hotspots"),
        namedProblem(
          "Not closed",
          idsOf(hotspots.filter(({ isClosed }) => !isClosed))
        )
      ),
    }
  },
}

// The gate AG-4 at the end of P4, from the tab AG-4 Gate Sign-Off of 02D. For
// development and tests, until Mesh & Parity (P4.2) is built with G-4.3 and G-4.4, the
// release list and what each role signs for.
export const unfinishedGate: Gate = {
  checks: [materialsLocked, loadCasesReady, resultsPass, hotspotsClosed],
  releases: [],
  signsFor: {},
}
