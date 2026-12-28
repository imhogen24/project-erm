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
import { numberText } from "@/lib/project-limits"
import {
  amountText,
  clearanceLimitOf,
  clearanceText,
  footprintOf,
  pairsOf,
  unratedPairs,
  zonesOf,
} from "@/lib/space-slp"
import { LAYOUT_TRADE_OFF, SPACE_SLP } from "@/lib/tool-id"

import { LEAST_CRITERIA, LEAST_MOVES } from "./layout-tables"
import { LEAST_PAIRS, LEAST_ZONES } from "./space-tables"

// The checks at the end of P6. The sheet has no numbers for them. P6.3 brings CHK-05 and
// CHK-06, REL-04 and what each role signs for, and moves them all to `built`.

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

// For development and tests, until P6.3 is built.
export const unfinishedGate: Gate = {
  checks: [zonesHaveRoom, noCrossTraffic, movesMeasured, layoutWins],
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
  ],
  signsFor: {
    CA: "Zones, hygiene, material flow and the layout drawing",
    PL: "Completion of the phase and readiness for P7",
  },
}
