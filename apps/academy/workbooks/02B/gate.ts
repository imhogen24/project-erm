import type { JsonObject } from "@imhogen/engine/db/schema"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import { z } from "zod"

import {
  countNamed,
  coverageOf,
  COVERED,
  frozenText,
  FULL_WEIGHT,
  hasEither,
  isFrozen,
  totalWeight,
  VERB_NOUN_OK,
  verbNounOf,
  weightText,
} from "@/lib/concept-work"
import {
  allProblems,
  idsWithout,
  tableOf,
  type Gate,
  type GateCheck,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import {
  FUNCTION_STRUCTURE,
  MORPH_MATRIX,
  ORGANS,
  TRANSFORMATION,
} from "@/lib/tool-id"

import { conceptsScreened, risksClosed, winnerReliable } from "./concept-checks"
import {
  EITHER,
  LEAST,
  LEAST_OPTIONS,
  operandColumns,
  operands,
  operatorName,
  operators,
} from "./fixed-rows"

const isFilled = (row: JsonObject, column: string) =>
  z.string().catch("").parse(row[column]).trim() !== ""

// "4 of 5 stages." while there are too few.
const tooFew = (count: number, least: number, what: string) =>
  count < least ? { problem: `${count} of ${least} ${what}.` } : {}

// Every cell of an operand, but for the two operators of which one is enough.
const operandNeeds = [...operandColumns, ...operators].flatMap(({ key }) =>
  EITHER.some((each) => each === key) ? [] : [key]
)

const processMapped: GateCheck = {
  id: "G-2.1",
  check: "Transformation process mapped",
  screen: TRANSFORMATION,
  limits: [],
  needed: () =>
    `${operands.length} operands, ${operators.length} operators, at least ${LEAST.stages} stages`,
  run: ({ records }) => {
    const work = records[TRANSFORMATION]
    const rows = tableOf(work, "operands")

    const openOperands = operands.filter((_, index) => {
      const row = rows[index] ?? {}

      return !hasEither(row) || !operandNeeds.every((key) => isFilled(row, key))
    })

    const unnamed = operators
      .filter(({ key }) => !rows.some((row) => isFilled(row, key)))
      .map(operatorName)

    const stages = countNamed(work, "stages")

    return {
      found: [
        `${operands.length - openOperands.length} of ${operands.length} operands`,
        `${operators.length - unnamed.length} of ${operators.length} operators`,
        `${stages} stages`,
      ].join(", "),
      ...allProblems(
        namedProblem("Not mapped yet", [...openOperands, ...unnamed]),
        tooFew(stages, LEAST.stages, "stages")
      ),
    }
  },
}

// Whether a row links to something, and all of it is still there to pick, by the
// same rule as the screen's list: a row with an ID and a name.
const linksTo = (payload: JsonObject | undefined, table: string) => {
  const known = new Set(
    ownRowOptions(
      [{ field: table, column: "id", describedBy: "name" }],
      payload ?? {}
    ).map(idOfOption)
  )

  return (row: JsonObject, column: string) => {
    const picks = picksOf(z.string().catch("").parse(row[column]))

    return picks.length > 0 && picks.every((pick) => known.has(pick))
  }
}

const functionsLinked: GateCheck = {
  id: "G-2.2",
  check: "Functions named and linked",
  screen: FUNCTION_STRUCTURE,
  alsoScreens: [TRANSFORMATION],
  limits: [],
  needed: () =>
    `At least ${LEAST.functions} functions and ${LEAST.evoked} evoked`,
  run: ({ records }) => {
    const work = records[FUNCTION_STRUCTURE]
    const functions = countNamed(work, "functions")
    const evoked = countNamed(work, "evokedFunctions")

    const notReady = [
      {
        table: "functions",
        link: "stages",
        isLinked: linksTo(records[TRANSFORMATION], "stages"),
      },
      {
        table: "evokedFunctions",
        link: "parents",
        isLinked: linksTo(work, "functions"),
      },
    ].flatMap(({ table, link, isLinked }) =>
      idsWithout(
        tableOf(work, table),
        (row) =>
          verbNounOf(z.string().catch("").parse(row.name)) === VERB_NOUN_OK &&
          isLinked(row, link)
      )
    )

    return {
      found: `${functions} functions, ${evoked} evoked`,
      ...allProblems(
        namedProblem("Not ready", notReady),
        tooFew(functions, LEAST.functions, "functions"),
        tooFew(evoked, LEAST.evoked, "evoked functions")
      ),
    }
  },
}

const matrixComplete: GateCheck = {
  id: "G-2.3",
  check: `Weights total ${FULL_WEIGHT}% and ${LEAST_OPTIONS} options for each row`,
  screen: MORPH_MATRIX,
  limits: [],
  needed: () =>
    `${weightText(FULL_WEIGHT)}, ${LEAST_OPTIONS} options in every row`,
  run: ({ records }) => {
    const work = records[MORPH_MATRIX]
    const rows = tableOf(work, "matrix")
    const weight = totalWeight(work)
    const short = idsWithout(rows, (row) => coverageOf(row) === COVERED)

    return {
      found: `${weightText(weight)}, ${rows.length - short.length} of ${rows.length} rows`,
      ...allProblems(
        weight === FULL_WEIGHT
          ? {}
          : { problem: `The weights total ${weightText(weight)}.` },
        namedProblem("Add options", short)
      ),
    }
  },
}

const organsFrozen: GateCheck = {
  id: "G-2.6",
  check: "Every organ frozen",
  screen: ORGANS,
  limits: [],
  needed: () => "All frozen",
  run: ({ records }) => {
    const rows = tableOf(records[ORGANS], "organs")

    return {
      found: frozenText(records[ORGANS]),
      ...(rows.length === 0
        ? { problem: "No organs are filled in yet." }
        : namedProblem("Not frozen", idsWithout(rows, isFrozen))),
    }
  },
}

// The gate AG-2 at the end of P2, from the tab AG-2 Gate Sign-Off of 02B. REL-05 of the
// sheet, the minutes of the concept review, is no row: a workspace asks for minutes or
// not.
export const gate: Gate = {
  checks: [
    processMapped,
    functionsLinked,
    matrixComplete,
    conceptsScreened,
    winnerReliable,
    organsFrozen,
    risksClosed,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P3a TrfP & P3b Function Structure Pack",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P4.1 Morph Matrix & P4.2 Synthesis Pack",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P4.2b/P4.4b/P4.5b Sketches & Organ Canvases",
      owner: "CA",
    },
    {
      id: "REL-04",
      deliverable: "P4.3 Believe Matrix & Weighted Pugh Report",
      owner: "AN",
    },
  ],
  signsFor: {
    PL: "Completeness and cycle plan",
    DE: "Transformation, functions, solutions and concept",
    AN: "Believe matrix, Pugh matrix and risks",
  },
}
