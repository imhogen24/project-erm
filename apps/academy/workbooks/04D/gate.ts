import { inWords } from "@imhogen/engine/fields/item-grid"

import { weightText } from "@/lib/concept-work"
import { tableOf, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  SENSITIVITY_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"

import {
  leastOf,
  rowStates,
  settledCheck,
  settledCount,
} from "../settled-tables"
import { totalWeight, valuesIn, valuesText, weightProblem } from "./benchmark"
import { rankingIn } from "./comparison"
import { scoreText } from "./mcda"
import { sensitivityIn, shiftOf, shiftText } from "./sensitivity"
import { gaps, scenarios } from "./sensitivity-tables"
import { alternatives, boundaries, criteria } from "./tables"
import { TOP_CANDIDATE, tradeoffs } from "./tradeoff-table"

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

// What is missing in a table every row of which must be finished.
function unfinishedIn(
  { least, plural }: Pick<typeof tradeoffs, "least" | "plural">,
  states: readonly { id: string; isFinished: boolean }[]
): string | undefined {
  const open = states.flatMap(({ id, isFinished }) => (isFinished ? [] : [id]))
  const finished = states.length - open.length

  return finished < least
    ? `Only ${finished} of ${least} ${plural} are complete.`
    : namedProblem("Not complete yet", open).problem
}

const winnerGoesOn: GateCheck = {
  id: "CHK-03",
  check: "One option wins and goes on as top candidate",
  screen: NORMALIZED_MCDA,
  alsoScreens: [CRITERIA_AND_WEIGHTS, TECH_REGISTRY],
  limits: [],
  needed: () =>
    `One winner, the only one marked ${TOP_CANDIDATE}, and at least ${tradeoffs.least} trade-offs`,
  run: ({ records }) => {
    const { winner, noWinner } = rankingIn(records)

    if (!winner) {
      return { found: "No winner", problem: noWinner }
    }

    const payload = records[NORMALIZED_MCDA]
    const rows = tableOf(payload, tradeoffs.field.key)
    const states = rowStates(tradeoffs, payload, records)

    const top = rows.flatMap((row, index) =>
      row.feeds === TOP_CANDIDATE
        ? [{ id: states[index]!.id, option: row.alternative }]
        : []
    )

    const others = top.filter(({ option }) => option !== winner.id)

    const problem =
      unfinishedIn(tradeoffs, states) ??
      (top.length === others.length
        ? `Mark ${winner.id} as ${TOP_CANDIDATE}.`
        : others.length > 0
          ? `Only the winner can be the top candidate. Change ${inWords(others.map(({ id }) => id))}.`
          : undefined)

    return {
      found: `${winner.id} wins with ${scoreText(winner.total)}`,
      ...(problem !== undefined && { problem }),
    }
  },
}

const winnerHolds: GateCheck = {
  id: "CHK-04",
  check: "The winner holds when the weights change",
  screen: SENSITIVITY_AND_GAPS,
  alsoScreens: [CRITERIA_AND_WEIGHTS, TECH_REGISTRY],
  limits: ["sensitivity_shift"],
  needed: (limits) =>
    `At least ${scenarios.least} scenarios, the same winner in each with ${shiftText(shiftOf(limits))} of the weight moved`,
  run: (work) => {
    const { base, each, sameText, isJudged } = sensitivityIn(
      work.records[SENSITIVITY_AND_GAPS],
      work
    )

    if (!base.winner) {
      return { found: "No winner", problem: base.noWinner }
    }

    const problem =
      unfinishedIn(scenarios, each) ??
      namedProblem(
        "The winner changes",
        each.flatMap(({ id, isSame }) => (isSame ? [] : [id]))
      ).problem

    return {
      found: isJudged
        ? `Same winner in ${sameText} scenarios`
        : "No scenario complete",
      ...(problem !== undefined && { problem }),
    }
  },
}

const gapsSettled: GateCheck = {
  ...settledCheck({
    id: "CHK-05",
    check: "No open gaps",
    screen: SENSITIVITY_AND_GAPS,
    tables: [gaps],
  }),
  needed: () => `At least ${gaps.least} gaps, each Routed or Closed`,
}

// The gate RG-4.
export const gate: Gate = {
  checks: [
    criteriaWeighed,
    optionsCompared,
    winnerGoesOn,
    winnerHolds,
    gapsSettled,
  ],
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
    {
      id: "REL-03",
      deliverable: "P4.3 Normalized MCDA Matrix & Trade-Offs",
      owner: "AN",
    },
    {
      id: "REL-04",
      deliverable: "P4.4 Sensitivity Scenarios & Radar Canvas",
      owner: "AN",
    },
  ],
  signsFor: {
    DE: "Boundaries, criteria and tech registry",
    AN: "Normalized MCDA and sensitivity",
    PL: "Gap routing and release list",
  },
}
