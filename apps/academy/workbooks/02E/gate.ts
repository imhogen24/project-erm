import { treeNodesOf } from "@/lib/assembly-tree"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import {
  partsCostOf,
  partsMassOf,
  partsOf,
  simulationChangesOf,
} from "@/lib/parts-list"
import { ASSY_TREE, MASTER_BOM } from "@/lib/tool-id"
import { BUDGET_NOT_SET, MASS_NOT_SET, totalWithin } from "@/lib/total-within"

import { BUY, LEAST, MAKE } from "./lists"

const tooFew = (count: number, least: number, what: string) =>
  count < least ? { problem: `${count} of ${least} ${what}.` } : {}

const idsOf = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

const partsListComplete: GateCheck = {
  id: "G-5.1",
  check: "Parts list complete",
  screen: MASTER_BOM,
  limits: [],
  needed: () => `At least ${LEAST.parts} parts, every one complete`,
  run: ({ records }) => {
    const parts = partsOf(records[MASTER_BOM])
    const made = parts.filter(({ makeBuy }) => makeBuy === MAKE).length
    const bought = parts.filter(({ makeBuy }) => makeBuy === BUY).length
    const incomplete = parts.filter(({ isComplete }) => !isComplete)

    return {
      found: `${parts.length} ${parts.length === 1 ? "part" : "parts"}, ${made} made, ${bought} bought`,
      ...allProblems(
        tooFew(parts.length, LEAST.parts, "parts"),
        namedProblem("Not complete", idsOf(incomplete))
      ),
    }
  },
}

const totalCostWithinCap: GateCheck = totalWithin({
  id: "G-5.2",
  check: "Total cost is within the budget cap",
  screen: MASTER_BOM,
  limit: "budget_cap",
  total: partsCostOf,
  empty: "No parts are filled in yet.",
  called: "the cap",
  notSet: BUDGET_NOT_SET,
  over: (total, by) => `The parts cost ${total}, ${by} over the budget cap.`,
})

const totalMassWithinLimit: GateCheck = totalWithin({
  id: "G-5.3",
  check: "Total dry mass is within the limit",
  screen: MASTER_BOM,
  limit: "max_dry_mass",
  total: partsMassOf,
  empty: "No parts are filled in yet.",
  called: "the limit",
  notSet: MASS_NOT_SET,
  over: (total, by) =>
    `The parts weigh ${total}, ${by} over the maximum dry mass.`,
})

const simulationChangesSynced: GateCheck = {
  id: "G-5.4",
  check: "Simulation changes are in the parts list",
  screen: MASTER_BOM,
  limits: [],
  needed: () => "Every hotspot of the fourth phase has a complete row on Yes",
  run: ({ records }) => {
    const payload = records[MASTER_BOM]

    if (payload === undefined) {
      return {
        found: "0 of 0",
        problem: "Master BOM is not started yet.",
      }
    }

    const changes = simulationChangesOf(payload)

    if (changes.hotspots.length === 0) {
      return { found: "No changes to carry over" }
    }

    return {
      found: `${changes.inPartsListCount} of ${changes.hotspots.length}`,
      ...allProblems(
        namedProblem("No row for", changes.missingHotspots),
        namedProblem("Not in the parts list yet", changes.notInPartsList)
      ),
    }
  },
}

const assemblyTreeComplete: GateCheck = {
  id: "G-5.5",
  check: "Assembly tree complete and locked",
  screen: ASSY_TREE,
  alsoScreens: [MASTER_BOM],
  limits: [],
  needed: () =>
    `At least ${LEAST.nodes} nodes, each complete, matching and locked, and every part in the tree`,
  run: ({ records }) => {
    const tree = treeNodesOf(records)
    const ready = tree.nodes.filter(({ isReady }) => isReady).length
    const incomplete = tree.nodes.filter(({ isComplete }) => !isComplete)

    const notMatching = tree.nodes.filter(
      ({ isComplete, isSynced }) => isComplete && !isSynced
    )

    const notLocked = tree.nodes.filter(
      ({ isComplete, isLocked }) => isComplete && !isLocked
    )

    return {
      found: `${ready} of ${tree.nodes.length} nodes, ${tree.coveredParts.length} of ${tree.bomParts.length} parts`,
      ...allProblems(
        tooFew(tree.nodes.length, LEAST.nodes, "nodes"),
        namedProblem("Not complete", idsOf(incomplete)),
        namedProblem("Not matching", idsOf(notMatching)),
        namedProblem("Not locked", idsOf(notLocked)),
        namedProblem("In no node", tree.missingParts)
      ),
    }
  },
}

// For development and tests, until P6.3 EDDMS 7-Gate & QA finishes the phase.
export const unfinishedGate: Gate = {
  checks: [
    partsListComplete,
    totalCostWithinCap,
    totalMassWithinLimit,
    simulationChangesSynced,
    assemblyTreeComplete,
  ],
  releases: [],
  signsFor: {},
}
