import { weightText } from "@/lib/concept-work"
import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { CRITERIA_AND_WEIGHTS, TECH_REGISTRY } from "@/lib/tool-id"

import {
  leastOf,
  rowStates,
  settledCheck,
  settledCount,
} from "../settled-tables"
import { totalWeight, valuesIn, valuesText, weightProblem } from "./benchmark"
import { alternatives, boundaries, criteria } from "./tables"

const settled = settledCheck({
  id: "CHK-01",
  check: "Boundaries locked, criteria approved, weights total 100%",
  screen: CRITERIA_AND_WEIGHTS,
  tables: [boundaries, criteria],
})

// The 100% is no limit: with any other sum the scores mean nothing.
const criteriaWeighed: GateCheck = {
  ...settled,
  needed: (limits) => `${settled.needed(limits)}, weights 100%`,
  run: (work) => {
    const { found, problem } = settled.run(work)
    const payload = work.records[CRITERIA_AND_WEIGHTS]
    const wrong = problem ?? weightProblem(payload)

    return {
      found: `${found}, weights ${weightText(totalWeight(payload))}`,
      ...(wrong !== undefined && { problem: wrong }),
    }
  },
}

const optionsCompared: GateCheck = {
  id: "CHK-02",
  check: "Enough options, no value missing",
  screen: TECH_REGISTRY,
  alsoScreens: [CRITERIA_AND_WEIGHTS],
  limits: ["min_benchmark_options"],
  needed: (limits) =>
    `At least ${leastOf(alternatives, limits)} options included, every value filled in`,
  run: ({ records, limits }) => {
    const registry = records[TECH_REGISTRY]
    const states = rowStates(alternatives, registry)
    const included = states.filter(({ isSettled }) => isSettled).length
    const least = leastOf(alternatives, limits)
    const values = valuesIn(registry, records)

    const problems = [
      namedProblem(
        "Not complete yet",
        states.flatMap(({ id, isFinished }) => (isFinished ? [] : [id]))
      ),
      included < least
        ? { problem: `Only ${included} of ${least} options are included.` }
        : {},
      // With no criteria the grid has no cell, and nothing was compared.
      values.all === 0 ? { problem: "There are no criteria yet." } : {},
      namedProblem("Values missing", values.missing),
    ]

    return {
      found: `${settledCount(alternatives, registry)} options included, ${valuesText(values)} values`,
      ...problems.find(({ problem }) => problem !== undefined),
    }
  },
}

// For development and tests until P4.3 and P4.4 are built.
export const unfinishedGate: Gate = {
  checks: [criteriaWeighed, optionsCompared],
  releases: [
    {
      id: "REL-01",
      deliverable: "P4.1 Decision Boundaries & 100% MCDA Weights",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P4.2 Normalized Tech & Market Registry",
      owner: "DE",
    },
  ],
  signsFor: {
    DE: "Boundaries, criteria and tech registry",
    AN: "Normalized MCDA and sensitivity",
    PL: "Gap routing and release list",
  },
}
