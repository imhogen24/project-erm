import {
  calculationsOf,
  factorText,
  isVerified,
  passedText,
  passes,
  verifiedText,
  type Calculation,
} from "@/lib/calculations"
import { isLoadVerified, isRequirementComplete } from "@/lib/design-loads"
import {
  allProblems,
  idsWithout,
  tableOf,
  type Gate,
  type GateCheck,
} from "@/lib/gate"
import { MOST_NAMED, namedProblem } from "@/lib/named-problem"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CONSTR_REQS,
  MATH_GROUPS,
  MORPH_MATRIX,
} from "@/lib/tool-id"

import { AT_LEAST, SAFETY_FACTOR } from "./equations"
import { LEAST } from "./lists"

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
function whyNot(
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

// What decides the winner of the second phase (lib/concept-choice.ts), which the first
// line of Constr Reqs & Loads shows.
const winnerFields = [
  { tool: MORPH_MATRIX, field: "matrix" },
  { tool: CONCEPT_SYNTHESIS, field: "concepts" },
  { tool: CONCEPT_SYNTHESIS, field: "path" },
  { tool: BELIEVE_AND_PUGH, field: "believe" },
  { tool: BELIEVE_AND_PUGH, field: "pugh" },
]

// The checks of AG-3, at the end of P3, on the two screens that are built. The issue that
// builds the other three adds G-3.5 to G-3.9 and the release list, and makes it `gate`.
export const unfinishedGate: Gate = {
  checks: [
    requirementsComplete,
    loadsVerified,
    groupsVerified,
    calculationsPass,
  ],
  releases: [],
  signsFor: {
    DE: "Requirements, groups, preliminary layout and parts list",
    AN: "Loads and calculations",
    CA: "CAD, clashes and DFMA",
  },
  uses: winnerFields.map((each) => ({ screen: CONSTR_REQS, ...each })),
}
