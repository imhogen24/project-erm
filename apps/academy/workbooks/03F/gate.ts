import {
  calibrationOf,
  errorLimitText,
  onTarget,
  percentText,
  scenariosOf,
} from "@/lib/des-simulation"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import {
  chooseLayout,
  criteriaOf,
  layoutsOf,
  layoutText,
  lowestLayoutsOf,
  movesOf,
  weightsProblem,
} from "@/lib/layout-trade-off"
import { namedProblem } from "@/lib/named-problem"
import { machinesFit } from "@/lib/placed-machines"
import {
  limitOf,
  NOT_SET,
  numberText,
  withUnit,
} from "@/lib/project-limits"
import {
  amountText,
  clearanceLimitOf,
  clearanceText,
  footprintOf,
  pairsOf,
  unratedPairs,
  zonesOf,
} from "@/lib/space-slp"
import {
  CAPACITY_BASIS,
  DES_SIMULATION,
  DESIGN_BASIS,
  LAYOUT_TRADE_OFF,
  PROCESS_SEQUENCE,
  SPACE_SLP,
  TIME_STUDY,
} from "@/lib/tool-id"

import { CALIBRATIONS, LEAST_ON_TARGET, LEAST_SCENARIOS } from "./des-tables"
import { LEAST_CRITERIA, LEAST_MOVES } from "./layout-tables"
import { LEAST_PAIRS, LEAST_ZONES } from "./space-tables"

// The checks at the end of P6. The sheet has no numbers for them.

const namesOf = <Row extends { id: string }>(
  rows: readonly Row[],
  isNamed: (row: Row) => boolean
) =>
  rows.flatMap((row, index) =>
    isNamed(row) ? [row.id || `row ${index + 1}`] : []
  )

const isIncomplete = ({ isComplete }: { isComplete: boolean }) => !isComplete

const tooFew = (rows: readonly unknown[], least: number, what: string) =>
  rows.length < least
    ? { problem: `Only ${rows.length} of ${least} ${what}.` }
    : {}

export const zonesHaveRoom: GateCheck = {
  id: "CHK-01",
  check: "Every zone has room for maintenance",
  screen: SPACE_SLP,
  limits: ["min_maintenance_clearance"],
  needed: (limits) =>
    `At least ${LEAST_ZONES} zones, each complete and with ${clearanceText(clearanceLimitOf(limits))} or more`,
  run: ({ records, limits }) => {
    const payload = records[SPACE_SLP]
    const all = zonesOf(payload, limits)

    return {
      found: `${all.filter(({ hasRoom }) => hasRoom).length} of ${all.length}, ${amountText(footprintOf(payload), " m²")}`,
      ...allProblems(
        tooFew(all, LEAST_ZONES, "zones"),
        namedProblem("Not complete", namesOf(all, isIncomplete)),
        namedProblem(
          "Too narrow",
          namesOf(all, ({ hasRoom }) => hasRoom === false)
        )
      ),
    }
  },
}

export const noCrossTraffic: GateCheck = {
  id: "CHK-02",
  check: "No hygiene cross-traffic",
  screen: SPACE_SLP,
  limits: [],
  needed: () =>
    `At least ${LEAST_PAIRS} pairs, each complete and Clean, and every raw zone paired with every high-care zone`,
  run: ({ records }) => {
    const payload = records[SPACE_SLP]
    const all = pairsOf(payload)
    const crossed = namesOf(all, ({ hasCrossTraffic }) => !!hasCrossTraffic)

    return {
      found: `${crossed.length} with cross-traffic, ${all.length} pairs`,
      ...allProblems(
        tooFew(all, LEAST_PAIRS, "pairs"),
        namedProblem("Not complete", namesOf(all, isIncomplete)),
        namedProblem("Cross-traffic", crossed),
        namedProblem("Not rated", unratedPairs(payload))
      ),
    }
  },
}

export const movesMeasured: GateCheck = {
  id: "CHK-03",
  check: "Material moves measured in every layout",
  screen: LAYOUT_TRADE_OFF,
  alsoScreens: [SPACE_SLP],
  limits: [],
  needed: () =>
    `All three layouts named, and at least ${LEAST_MOVES} moves, each complete`,
  run: ({ records }) => {
    const payload = records[LAYOUT_TRADE_OFF]
    const all = movesOf(records, payload)
    const complete = all.filter(({ isComplete }) => isComplete).length
    const lowest = lowestLayoutsOf(payload, all).map(({ layout }) => layout)

    return {
      found: `${complete} of ${all.length}, lowest ${lowest.join(", ") || "-"}`,
      ...allProblems(
        tooFew(all, LEAST_MOVES, "moves"),
        layoutsOf(payload).some(({ name }) => name === "")
          ? { problem: "Name every layout." }
          : {},
        namedProblem("Not complete", namesOf(all, isIncomplete))
      ),
    }
  },
}

export const layoutWins: GateCheck = {
  id: "CHK-04",
  check: "A layout wins the comparison",
  screen: LAYOUT_TRADE_OFF,
  limits: [],
  needed: () =>
    `At least ${LEAST_CRITERIA} criteria, each complete, weights that total 100%, and one winner`,
  run: ({ records }) => {
    const payload = records[LAYOUT_TRADE_OFF]
    const all = criteriaOf(payload)
    const { winner, tie } = chooseLayout(payload)

    return {
      found: winner
        ? `${layoutText(winner)}, ${numberText(winner.total)}`
        : "-",
      ...allProblems(
        tooFew(all, LEAST_CRITERIA, "criteria"),
        namedProblem("Not complete", namesOf(all, isIncomplete)),
        { problem: weightsProblem(payload) },
        { problem: tie }
      ),
    }
  },
}

export const simulationMatches: GateCheck = {
  id: "CHK-05",
  check: "Simulation matches real or design data",
  screen: DES_SIMULATION,
  limits: ["simulation_error_limit"],
  needed: (limits) =>
    `All ${CALIBRATIONS.length} rows complete, each at most ${errorLimitText(limits)} off`,
  run: ({ records, limits }) => {
    const { rows, largestError } = calibrationOf(
      records[DES_SIMULATION],
      limits
    )

    const passed = rows.filter(({ isComplete, passes }) => isComplete && passes)

    const { problem: off } = namedProblem(
      `More than ${errorLimitText(limits)} off`,
      rows.flatMap(({ id, error, passes }) =>
        passes === false ? [`${id} (${percentText(error)})`] : []
      )
    )

    return {
      found: `${passed.length} of ${rows.length}, largest error ${percentText(largestError)}`,
      ...allProblems(
        namedProblem("Not complete", namesOf(rows, isIncomplete)),
        { problem: off && `${off} Calibrate the model again.` }
      ),
    }
  },
}

export const TARGET_NOT_SET =
  "The target throughput is not set. Ask your supervisor to set it."

const throughputText = (value: number) =>
  withUnit(limitOf("target_throughput"), value)

export const scenariosReachTarget: GateCheck = {
  id: "CHK-06",
  check: "Scenarios reach the target throughput",
  screen: DES_SIMULATION,
  // The second says whether the model is calibrated.
  limits: ["target_throughput", "simulation_error_limit"],
  needed: ({ target_throughput: target }) =>
    target === null
      ? NOT_SET
      : `A calibrated model and at least ${LEAST_SCENARIOS} scenarios, each complete, ${LEAST_ON_TARGET} of them with ${throughputText(target)} or more`,
  run: ({ records, limits }) => {
    const payload = records[DES_SIMULATION]
    const target = limits.target_throughput

    if (target === null) {
      return { found: "-", problem: TARGET_NOT_SET }
    }

    if (!calibrationOf(payload, limits).isCalibrated) {
      return { found: "-", problem: "Calibrate the model first." }
    }

    const { rows, best } = scenariosOf(payload, limits)
    const reached = onTarget(rows)

    return {
      found: `${reached} of ${rows.length} meet ${throughputText(target)}, best ${best ? numberText(best.throughput) : "-"}`,
      ...allProblems(
        tooFew(rows, LEAST_SCENARIOS, "scenarios"),
        namedProblem("Not complete", namesOf(rows, isIncomplete)),
        reached < LEAST_ON_TARGET
          ? {
              problem: `Only ${reached} of ${LEAST_ON_TARGET} scenarios ${reached === 1 ? "reaches" : "reach"} ${throughputText(target)}.`,
            }
          : {}
      ),
    }
  },
}

// What the approved figures of P6.3 are worked out from, on either route
// (server/phases/approved-figures.ts).
const figureFields = [
  { tool: PROCESS_SEQUENCE, field: "steps" },
  ...["stations", "shift", "breaks", "batch"].map((field) => ({
    tool: CAPACITY_BASIS,
    field,
  })),
  { tool: TIME_STUDY, field: "trials" },
  { tool: TIME_STUDY, field: "oee" },
  { tool: DESIGN_BASIS, field: "designBasis" },
]

// Of the machines the layout places at their real size.
export const machinesFitZones: GateCheck = {
  id: "CHK-07",
  check: "Finished machines fit their zones",
  screen: SPACE_SLP,
  limits: [],
  needed: () =>
    "In each zone, its finished machines take at most its Equip Area",
  run: ({ records, given }) => machinesFit(records[SPACE_SLP], given),
}

// The gate PG-6 at the end of P6 Layout and simulation.
export const gate: Gate = {
  checks: [
    zonesHaveRoom,
    noCrossTraffic,
    movesMeasured,
    layoutWins,
    simulationMatches,
    scenariosReachTarget,
    machinesFitZones,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P6.1 Space Allocation & Muther SLP Pack",
      owner: "CA",
    },
    {
      id: "REL-02",
      deliverable: "P6.2 From-To Flow & Layout Trade-Off Report",
      owner: "CA",
    },
    {
      id: "REL-03",
      deliverable: "Scaled Facility Layout CAD Drawing",
      owner: "CA",
    },
    {
      id: "REL-04",
      deliverable: "P6.3 Calibrated DES Model & Scenario Report",
      owner: "AN",
    },
  ],
  signsFor: {
    CA: "Space, hygiene, material flow and the layout drawing",
    AN: "DES calibration and scenarios",
    PL: "Phase completeness and readiness for P7",
  },
  uses: figureFields.map((each) => ({ screen: DES_SIMULATION, ...each })),
}
