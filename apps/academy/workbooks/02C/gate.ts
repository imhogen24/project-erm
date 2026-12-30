import {
  dfmaResultsOf,
  isCadClean,
  totalClashesOf,
} from "@/lib/cad-dfma"
import {
  calculationsOf,
  factorText,
  isVerified,
  passedText,
  passes,
  verifiedText,
  type Calculation,
} from "@/lib/calculations"
import {
  bomTotalOf,
  isPartComplete,
  namedPartsOf,
} from "@/lib/definitive-spec"
import { isLoadVerified, isRequirementComplete } from "@/lib/design-loads"
import {
  allProblems,
  idsWithout,
  tableOf,
  type Gate,
  type GateCheck,
} from "@/lib/gate"
import { MOST_NAMED, namedProblem } from "@/lib/named-problem"
import {
  dryMassOf,
  isZoneLocked,
  machineDimensionsOf,
  oversizedZonesOf,
} from "@/lib/prelim-layout"
import { limitOf, NOT_SET, numberText, withUnit } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  CAD_CLASH_DFMA,
  CONCEPT_SYNTHESIS,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  MATH_GROUPS,
  MORPH_MATRIX,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import {
  BUDGET_NOT_SET,
  MASS_NOT_SET,
  neededWithin,
  totalWithin,
  withinLimit,
} from "@/lib/total-within"

import { AT_LEAST, SAFETY_FACTOR } from "./equations"
import { DFMA_ROWS, LEAST, PASS } from "./lists"

// "11 of 12 requirements."
const tooFew = (count: number, least: number, what: string) =>
  count < least ? { problem: `${count} of ${least} ${what}.` } : {}

const requirementsComplete: GateCheck = {
  id: "G-3.1",
  check: "Requirements complete and linked",
  screen: CONSTR_REQS,
  limits: [],
  needed: () => `At least ${LEAST.requirements}, all complete`,
  run: ({ records }) => {
    const rows = tableOf(records[CONSTR_REQS], "requirements")
    const short = idsWithout(rows, isRequirementComplete)

    return {
      found: `${rows.length - short.length} of ${rows.length}`,
      ...allProblems(
        tooFew(rows.length, LEAST.requirements, "requirements"),
        namedProblem("Not complete", short)
      ),
    }
  },
}

const loadsVerified: GateCheck = {
  id: "G-3.2",
  check: "Loads verified",
  screen: CONSTR_REQS,
  limits: [],
  needed: () => `At least ${LEAST.loads}, all verified`,
  run: ({ records }) => {
    const rows = tableOf(records[CONSTR_REQS], "loads")
    const open = idsWithout(rows, isLoadVerified)

    return {
      found: `${rows.length - open.length} of ${rows.length}`,
      ...allProblems(
        tooFew(rows.length, LEAST.loads, "loads"),
        namedProblem("Not verified", open)
      ),
    }
  },
}

const groupsVerified: GateCheck = {
  id: "G-3.3",
  check: "Groups verified",
  screen: MATH_GROUPS,
  limits: [],
  needed: () => `At least ${LEAST.groups}, all verified`,
  run: ({ records }) => {
    const rows = tableOf(records[MATH_GROUPS], "groups")

    return {
      found: verifiedText(rows),
      ...allProblems(
        tooFew(rows.length, LEAST.groups, "groups"),
        namedProblem("Not verified", idsWithout(rows, isVerified))
      ),
    }
  },
}

const factorLimit = limitOf("min_safety_factor")

const factorNeeded = (limit: number | null) =>
  limit === null ? NOT_SET : withUnit(factorLimit, limit)

// "MM-4 has a safety factor of 1.997, below 2.0", or nothing for one that passes.
export function whyNot(
  calculation: Calculation,
  minimum: number | null
): string | undefined {
  const { id, check, factor, isImpossible } = calculation
  const passed = passes(calculation, minimum)

  if (passed) {
    return undefined
  }

  if (passed === undefined) {
    return `${id} is not complete`
  }

  if (isImpossible) {
    return `${id} has no clearance`
  }

  if (check === SAFETY_FACTOR && factor !== undefined) {
    return `${id} has a safety factor of ${factorText(factor)}, below ${factorNeeded(minimum)}`
  }

  return `${id} is ${check === AT_LEAST ? "under" : "over"} its limit`
}

// A sentence for each of the first five, and how many more there are.
function notPassed(reasons: readonly string[]) {
  const more = reasons.length - MOST_NAMED
  const said = reasons.slice(0, MOST_NAMED).join(". ")

  return reasons.length === 0
    ? {}
    : {
        problem: `Not passed: ${said}${more > 0 ? ` and ${more} more` : ""}.`,
      }
}

const calculationsPass: GateCheck = {
  id: "G-3.4",
  check: "Calculations pass",
  screen: MATH_GROUPS,
  limits: ["min_safety_factor"],
  needed: ({ min_safety_factor: minimum }) =>
    `At least ${LEAST.calculations}, all pass. Safety factor at least ${factorNeeded(minimum)}`,
  run: ({ records, limits: { min_safety_factor: minimum } }) => {
    const calculations = calculationsOf(records[MATH_GROUPS])

    return {
      found: passedText(calculations, minimum),
      ...allProblems(
        tooFew(calculations.length, LEAST.calculations, "calculations"),
        notPassed(calculations.flatMap((each) => whyNot(each, minimum) ?? []))
      ),
    }
  },
}

const zonesLockedAndInsideSize: GateCheck = {
  id: "G-3.5",
  check: "Zones locked and inside the allowed size",
  screen: PRELIM_LAYOUT,
  limits: [],
  needed: () => `At least ${LEAST.zones} zones, all locked, within allowed size`,
  run: ({ records }) => {
    const payload = records[PRELIM_LAYOUT]
    const zones = tableOf(payload, "zones")
    const open = idsWithout(zones, isZoneLocked)
    const dims = machineDimensionsOf(payload)

    const incompleteDims = dims.flatMap(({ dimension, isComplete }) =>
      isComplete ? [] : [dimension]
    )

    const overDims = dims.flatMap(({ word, roomLeft }) =>
      roomLeft !== undefined && roomLeft < 0
        ? [{ problem: `The ${word} is ${numberText(-roomLeft)} mm over.` }]
        : []
    )

    const oversized = oversizedZonesOf(payload)

    const machineText = dims.every(({ machine }) => machine !== undefined)
      ? `, ${dims.map(({ machine }) => numberText(machine!)).join(" x ")} mm`
      : ""

    return {
      found: `${zones.length - open.length} of ${zones.length} zones${machineText}`,
      ...allProblems(
        tooFew(zones.length, LEAST.zones, "zones"),
        namedProblem("Not locked", open),
        namedProblem("Machine size not complete", incompleteDims),
        ...overDims,
        namedProblem("Larger than the machine", oversized)
      ),
    }
  },
}

const dryMassWithinLimit: GateCheck = totalWithin({
  id: "G-3.6",
  check: "Dry mass within the limit",
  screen: PRELIM_LAYOUT,
  limit: "max_dry_mass",
  total: dryMassOf,
  empty: "No zones are filled in yet.",
  called: "the limit",
  notSet: MASS_NOT_SET,
  over: (total, by) =>
    `The zones weigh ${total}, ${by} over the maximum dry mass.`,
})

const partsWithinBudget: GateCheck = {
  id: "G-3.7",
  check: "Parts specified within the budget cap",
  screen: DEFINITIVE_SPEC,
  limits: ["budget_cap"],
  needed: (limits) =>
    `At least ${LEAST.parts}, all complete. ${neededWithin("budget_cap", limits)}`,
  run: ({ records, limits }) => {
    const payload = records[DEFINITIVE_SPEC]
    const parts = tableOf(payload, "parts")
    const named = namedPartsOf(payload)
    const incomplete = idsWithout(parts, isPartComplete)
    const total = bomTotalOf(payload) ?? 0

    const budget = withinLimit(total, limits.budget_cap, {
      limit: "budget_cap",
      called: "the cap",
      notSet: BUDGET_NOT_SET,
      over: (sum, by) => `The parts cost ${sum}, ${by} over the budget cap.`,
    })

    const problems = allProblems(
      tooFew(named.length, LEAST.parts, "parts"),
      namedProblem("Not complete", incomplete),
      { problem: budget.problem }
    )

    const found = `${named.length} ${named.length === 1 ? "part" : "parts"}, ${budget.found}`

    if (problems.problem !== undefined) {
      return { found, problem: problems.problem }
    }

    return budget.note ? { found, note: budget.note } : { found }
  },
}

const cadClean: GateCheck = {
  id: "G-3.8",
  check: "CAD clean, no hard clashes",
  screen: CAD_CLASH_DFMA,
  limits: [],
  needed: () => `At least ${LEAST.cad}, all clean`,
  run: ({ records }) => {
    const rows = tableOf(records[CAD_CLASH_DFMA], "cad")
    const notClean = idsWithout(rows, isCadClean)
    const clashes = totalClashesOf(rows)

    return {
      found: `${rows.length - notClean.length} of ${rows.length} clean, ${clashes} ${clashes === 1 ? "clash" : "clashes"}`,
      ...allProblems(
        tooFew(rows.length, LEAST.cad, "sub-assemblies"),
        namedProblem("Not clean", notClean)
      ),
    }
  },
}

const dfmaPass: GateCheck = {
  id: "G-3.9",
  check: "All DFMA checks pass",
  screen: CAD_CLASH_DFMA,
  alsoScreens: [PRELIM_LAYOUT],
  limits: ["max_dry_mass"],
  needed: () => `${DFMA_ROWS.length} of ${DFMA_ROWS.length}`,
  run: ({ records, limits }) => {
    const results = dfmaResultsOf(records[CAD_CLASH_DFMA], { records, limits })
    const passed = results.filter(({ result }) => result === PASS).length
    const missingLimit = limits.max_dry_mass === null

    const unmet = results.flatMap(({ id, result }) =>
      result === PASS || (id === "DFM-04" && missingLimit) ? [] : [id]
    )

    return {
      found: `${passed} of ${DFMA_ROWS.length}`,
      ...allProblems(
        missingLimit ? { problem: MASS_NOT_SET } : {},
        namedProblem("Not met", unmet)
      ),
    }
  },
}

// What decides the winner of the second phase (lib/concept-choice.ts), which the first
// line of Constr Reqs & Loads shows.
const winnerFields = [
  { tool: MORPH_MATRIX, field: "matrix" },
  { tool: CONCEPT_SYNTHESIS, field: "concepts" },
  { tool: CONCEPT_SYNTHESIS, field: "path" },
  { tool: BELIEVE_AND_PUGH, field: "believe" },
  { tool: BELIEVE_AND_PUGH, field: "pugh" },
]

// The gate AG-3 at the end of P3, from the tab AG-3 Gate Sign-Off of 02C.
// REL-05 belongs to the supervisor, and the approval in the app stands for it.
export const gate: Gate = {
  checks: [
    requirementsComplete,
    loadsVerified,
    groupsVerified,
    calculationsPass,
    zonesLockedAndInsideSize,
    dryMassWithinLimit,
    partsWithinBudget,
    cadClean,
    dfmaPass,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P5a.1–5a.4 Constr Reqs & Math Models Pack",
      owner: "AN",
    },
    {
      id: "REL-02",
      deliverable: "P5a.5 & P5b.1 Layout & Critical Fits Canvases",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "Parametric 3D CAD Assembly (STEP + Native)",
      owner: "CA",
    },
    {
      id: "REL-04",
      deliverable: "P5b.2 Definitive Part Specs & Prelim BOM",
      owner: "DE",
    },
  ],
  signsFor: {
    DE: "Requirements, groups, preliminary layout and parts list",
    AN: "Loads and calculations",
    CA: "CAD, clashes and DFMA",
  },
  uses: winnerFields.map((each) => ({ screen: CONSTR_REQS, ...each })),
}
