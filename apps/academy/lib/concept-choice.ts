import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import {
  ACROSS,
  addedRowsOf,
  gridRowsIn,
  inWords,
  isGridPick,
  isOffered,
  itemGridOf,
  type GridPick,
  type GridRow,
  type ItemGridValue,
  type ItemGridWorked,
} from "@imhogen/engine/fields/item-grid"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { believeOf } from "@imhogen/engine/fields/score-grid"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import type { Around } from "@/lib/live-values"
import { FULL_WEIGHT, weightText } from "@/lib/concept-work"
import { tableOf } from "@/lib/gate"
import { limitOf, numberText, rounded, withUnit } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  MORPH_MATRIX,
} from "@/lib/tool-id"
import {
  believeCriteria,
  CLOSED,
  LEAST_CRITERIA,
  MEETS,
  WINNER,
} from "@/workbooks/02B/concept-lists"

// How the concepts of 02B are judged: the path and the verdict of Concept Synthesis
// (P4.2), the scores of Believe & Pugh (P4.3) and the winner. Pure functions of the
// saved answers and the limits. The screens show with them what is typed, the phase's
// checks (workbooks/02B/concept-checks.ts) work it out again, and later phases read the
// winner through server/phases/approved-winner.ts. None of it is ever stored.

export const NOTHING = "-"

const text = z.string().catch("")

const number = z.number().optional().catch(undefined)

const textIn = (row: JsonObject, column: string) =>
  text.parse(row[column]).trim()

// The exact decimals of a number, a half always up. `toFixed` alone reads 1.005 as
// slightly less.
export function decimalText(value: number, decimals: number): string {
  const moved = Math.round(Number(`${rounded(value)}e${decimals}`))

  return Number(`${moved}e-${decimals}`).toFixed(decimals)
}

const believeText = (value: number | undefined) =>
  value === undefined ? NOTHING : decimalText(value, 3)

const totalText = (value: number | undefined) =>
  value === undefined ? NOTHING : decimalText(value, 2)

// "1.2", "0.72" or "0.645".
const weightedText = (value: number | undefined) =>
  value === undefined ? NOTHING : String(Number(decimalText(value, 3)))

// ---- The path ----

export type PathStep = {
  row: string
  functionName: string
  pick?: GridPick
  // Whether the pick is still one of the row's options.
  isOffered: boolean
}

// The functions of the matrix, each a step of every path.
const functionsOf = (matrix: JsonObject | undefined): GridRow[] =>
  gridRowsIn(
    {
      tool: MORPH_MATRIX,
      field: "matrix",
      column: "id",
      shows: [{ key: "name", label: "Function" }],
      options: { column: "options", part: "solution" },
    },
    matrix ?? {}
  )

function pathOf(
  concept: string,
  path: ItemGridValue,
  functions: readonly GridRow[]
): PathStep[] {
  const picks = path.cells[concept] ?? {}

  return functions.map((row) => {
    const pick = picks[row.id]?.option
    const held = isGridPick(pick) ? pick : undefined

    return {
      row: row.id,
      functionName: row.texts.name ?? "",
      pick: held,
      isOffered: held !== undefined && isOffered(row, held),
    }
  })
}

const pathText = (path: readonly PathStep[]) =>
  path.length === 0
    ? NOTHING
    : path.map(({ pick }) => pick?.letter ?? "?").join("-")

const isFull = (path: readonly PathStep[]) =>
  path.length > 0 && path.every((step) => step.isOffered)

type WithPath = { id: string; path: readonly PathStep[] }

// The concepts that make the same choice in every row, as sentences.
export function samePaths(concepts: readonly WithPath[]): string[] {
  const groups = Map.groupBy(
    concepts.filter(({ path }) => isFull(path)),
    ({ path }) => pathText(path)
  )

  return [...groups.values()].flatMap((same) =>
    same.length > 1
      ? `${inWords(same.map(({ id }) => id))} make the same choices.`
      : []
  )
}

// ---- The verdict ----

export type Screening = {
  verdict: "pass" | "conditional" | "fail"
  text: string
}

const isCost = (cost: number | undefined): cost is number =>
  cost !== undefined && cost > 0

const costText = (cost: number) =>
  withUnit(
    { ...limitOf("budget_cap"), decimals: Number.isInteger(cost) ? 0 : 2 },
    cost
  )

// Undefined while the question, the cost or the budget cap is missing.
export function screeningOf(
  meetsFixed: JsonValue | undefined,
  cost: number | undefined,
  budgetCap: number | null
): Screening | undefined {
  const isAnswered = Object.values(MEETS).some((each) => each === meetsFixed)

  if (!isAnswered || !isCost(cost) || budgetCap === null) {
    return undefined
  }

  const over = rounded(cost - budgetCap)

  const reasons = [
    ...(meetsFixed === MEETS.no ? ["does not meet the Fixed specs"] : []),
    ...(over > 0 ? [`${costText(over)} over the budget cap`] : []),
  ]

  if (reasons.length > 0) {
    return { verdict: "fail", text: `Fail: ${reasons.join(", ")}` }
  }

  return meetsFixed === MEETS.partial
    ? {
        verdict: "conditional",
        text: "Conditional: does not meet every Fixed spec",
      }
    : { verdict: "pass", text: "Pass" }
}

// ---- The scores ----

const MEANINGS = [
  { atLeast: 0.8, meaning: "Highly reliable" },
  { atLeast: 0.6, meaning: "Promising, needs validation" },
  { atLeast: 0.4, meaning: "High uncertainty" },
] as const

// What an average means. It is judged as it is, never as it is shown.
export const meaningOf = (score: number | undefined): string =>
  score === undefined
    ? NOTHING
    : (MEANINGS.find(({ atLeast }) => score >= atLeast)?.meaning ??
      "Not viable")

// The average, or undefined while one is missing.
export function averageOf(
  values: readonly (number | undefined)[]
): number | undefined {
  const known = values.filter((value) => value !== undefined)

  return known.length < values.length || known.length === 0
    ? undefined
    : rounded(known.reduce((sum, value) => sum + value, 0) / known.length)
}

const criteriaIds = believeCriteria.map((_, index) => String(index + 1))

type BelieveRow = { knowledge?: number; confidence?: number; believe?: number }

export function believeRowsOf(
  concept: string,
  grid: ItemGridValue
): BelieveRow[] {
  const cells = grid.cells[concept] ?? {}

  return criteriaIds.map((id) => {
    const knowledge = number.parse(cells[id]?.knowledge)
    const confidence = number.parse(cells[id]?.confidence)

    return { knowledge, confidence, believe: believeOf(knowledge, confidence) }
  })
}

type Criterion = { id: string; weight?: number; rationale: string }

function criteriaOf(choice: JsonObject | undefined): Criterion[] {
  const value = itemGridOf(choice?.pugh)

  return addedRowsOf(value, LEAST_CRITERIA).map((id) => ({
    id,
    weight: number.parse(value.own[id]?.weight),
    rationale: text.parse(value.own[id]?.rationale).trim(),
  }))
}

// The sum of the weights, to two decimals.
const totalWeightOf = (criteria: readonly Criterion[]) =>
  Number(criteria.reduce((sum, { weight = 0 }) => sum + weight, 0).toFixed(2))

const scoresOf = (
  concept: string,
  grid: ItemGridValue,
  criteria: readonly Criterion[]
) => {
  const cells = grid.cells[concept] ?? {}

  return criteria.map(({ id, weight }) => {
    const score = number.parse(cells[id]?.score)

    return {
      score,
      weighted:
        score === undefined || weight === undefined
          ? undefined
          : (weight * score) / 100,
    }
  })
}

// ---- The winner ----

export type Judged = {
  id: string
  name: string
  cost?: number
  // The Fixed specifications the team says it does not meet.
  notMet: string[]
  screening?: Screening
  path: PathStep[]
  // The average of the Believe values, and the sum of the weighted scores. Each is
  // undefined while one it is made of is missing.
  believe?: number
  pugh?: number
  // Both of them are there.
  isScored: boolean
}

export type Judgement = {
  concepts: Judged[]
  winner?: Judged
  // Why there is none.
  noWinner?: string
}

function conceptsIn({ records, limits }: Around): Judged[] {
  const synthesis = records[CONCEPT_SYNTHESIS]
  const choice = records[BELIEVE_AND_PUGH]
  const criteria = criteriaOf(choice)

  // Each is read once for all concepts.
  const believeGrid = itemGridOf(choice?.believe)
  const pughGrid = itemGridOf(choice?.pugh)
  const pathGrid = itemGridOf(synthesis?.path)
  const functions = functionsOf(records[MORPH_MATRIX])

  return tableOf(synthesis, "concepts").flatMap((row) => {
    const id = textIn(row, "id")

    if (id === "") {
      return []
    }

    const cost = number.parse(row.cost)

    const weighted = scoresOf(id, pughGrid, criteria).map(
      (each) => each.weighted
    )

    const believe = averageOf(
      believeRowsOf(id, believeGrid).map((each) => each.believe)
    )

    // A weight nobody typed leaves it out too.
    const pugh = weighted.every((each) => each !== undefined)
      ? rounded(weighted.reduce((sum, each) => sum + each, 0))
      : undefined

    return [
      {
        id,
        name: textIn(row, "name"),
        cost,
        notMet: picksOf(textIn(row, "notMet")),
        screening: screeningOf(row.meetsFixed, cost, limits.budget_cap),
        path: pathOf(id, pathGrid, functions),
        believe,
        pugh,
        isScored: believe !== undefined && pugh !== undefined,
      },
    ]
  })
}

export const isViable = ({ screening }: Pick<Judged, "screening">) =>
  screening !== undefined && screening.verdict !== "fail"

export const NO_BUDGET_CAP = "The supervisor has not set the budget cap."

// Which concept wins: the highest Pugh total among those that pass the screening, with
// or without a condition. The one place that says so.
export function judge(work: Around): Judgement {
  const concepts = conceptsIn(work)
  const none = (noWinner: string): Judgement => ({ concepts, noWinner })

  if (concepts.length === 0) {
    return none("There are no concepts yet.")
  }

  if (work.limits.budget_cap === null) {
    return none(NO_BUDGET_CAP)
  }

  const unready = concepts.filter(
    ({ screening, isScored }) => !screening || !isScored
  )

  if (unready.length > 0) {
    return none(
      `${inWords(unready.map(({ id }) => id))} ${unready.length === 1 ? "is" : "are"} not fully scored or screened yet.`
    )
  }

  const weight = totalWeightOf(criteriaOf(work.records[BELIEVE_AND_PUGH]))

  if (weight !== FULL_WEIGHT) {
    return none(`The weights total ${weightText(weight)}.`)
  }

  const viable = concepts.filter(isViable)

  if (viable.length === 0) {
    return none("No concept passes the screening.")
  }

  const highest = Math.max(...viable.map(({ pugh = 0 }) => pugh))
  const best = viable.filter(({ pugh }) => pugh === highest)

  return best.length === 1
    ? { concepts, winner: best[0] }
    : none(`${inWords(best.map(({ id }) => id))} have the same total.`)
}

// "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater".
export const titleOf = ({ id, name }: Pick<Judged, "id" | "name">) =>
  `${id} ${name}`.trim()

// ---- What the screens show ----

const withOwn = (around: Around, toolId: string, own: JsonObject): Around => ({
  ...around,
  records: { ...around.records, [toolId]: own },
})

export function synthesisValues(
  payload: JsonObject,
  around: Around
): JsonObject {
  const judged = new Map(
    conceptsIn(withOwn(around, CONCEPT_SYNTHESIS, payload)).map((concept) => [
      concept.id,
      concept,
    ])
  )

  return {
    concepts: tableOf(payload, "concepts").map((row) => {
      const concept = judged.get(textIn(row, "id"))

      return {
        ...row,
        optionPath: concept ? pathText(concept.path) : NOTHING,
        verdict: concept?.screening?.text ?? NOTHING,
      }
    }),
  }
}

export const winnerValues = (
  _payload: JsonObject,
  around: Around
): JsonObject => {
  const { winner } = judge(around)

  return { winningConcept: winner ? titleOf(winner) : NOTHING }
}

export const openRisksOf = (choice: JsonObject | undefined) =>
  tableOf(choice, "risks").filter(({ status }) => status !== CLOSED)

export function choiceValues(payload: JsonObject, around: Around): JsonObject {
  const { concepts, winner, noWinner } = judge(
    withOwn(around, BELIEVE_AND_PUGH, payload)
  )

  const criteria = criteriaOf(payload)
  const believeGrid = itemGridOf(payload.believe)
  const pughGrid = itemGridOf(payload.pugh)

  const by = <Held>(of: (concept: Judged) => Held): Record<string, Held> =>
    Object.fromEntries(concepts.map((concept) => [concept.id, of(concept)]))

  const believeWorked = {
    cells: by(({ id }) =>
      Object.fromEntries(
        believeRowsOf(id, believeGrid).map(({ believe }, index) => [
          criteriaIds[index]!,
          { believe: believeText(believe) },
        ])
      )
    ),
    foot: {
      average: {
        items: by(({ id, believe }) => {
          const rows = believeRowsOf(id, believeGrid)

          return {
            knowledge: believeText(averageOf(rows.map((row) => row.knowledge))),
            confidence: believeText(
              averageOf(rows.map((row) => row.confidence))
            ),
            believe: believeText(believe),
          }
        }),
      },
      meaning: {
        items: by(({ believe }) => ({ [ACROSS]: meaningOf(believe) })),
      },
    },
  } satisfies ItemGridWorked

  const pughWorked = {
    cells: by(({ id }) =>
      Object.fromEntries(
        scoresOf(id, pughGrid, criteria).map(({ weighted }, index) => [
          criteria[index]!.id,
          { weighted: weightedText(weighted) },
        ])
      )
    ),
    foot: {
      total: {
        own: { weight: weightText(totalWeightOf(criteria)) },
        items: by(({ pugh }) => ({ weighted: totalText(pugh) })),
      },
    },
  } satisfies ItemGridWorked

  return {
    believeWorked,
    pughWorked,
    result: concepts.map((concept) => ({
      concept: titleOf(concept),
      screening: concept.screening?.text ?? NOTHING,
      believe: believeText(concept.believe),
      meaning: meaningOf(concept.believe),
      pugh: totalText(concept.pugh),
      result: concept.id === winner?.id ? WINNER : NOTHING,
    })),
    noWinner: noWinner ?? "",
    openRisks: String(openRisksOf(payload).length),
  }
}

// ---- What is wrong beyond the cells' own rules ----

export function synthesisProblems(
  payload: JsonObject,
  around: Around
): FieldError[] {
  return [
    ...tableOf(payload, "concepts").flatMap((row, index): FieldError[] => {
      const at = { field: "concepts", row: index }

      return [
        ...([MEETS.partial, MEETS.no].some((each) => each === row.meetsFixed) &&
        picksOf(textIn(row, "notMet")).length === 0
          ? [
              {
                ...at,
                column: "notMet",
                message: "Pick the specifications it does not meet.",
              },
            ]
          : []),
        ...(number.parse(row.cost) !== undefined &&
        !isCost(number.parse(row.cost))
          ? [
              {
                ...at,
                column: "cost",
                message: "The cost must be more than 0.",
              },
            ]
          : []),
      ]
    }),
    ...samePaths(conceptsIn(withOwn(around, CONCEPT_SYNTHESIS, payload))).map(
      (message) => ({ field: "path", message })
    ),
  ]
}

// From this Confidence on, a team says what it is based on.
export const NEEDS_EVIDENCE = 0.8

const SHORTEST_RATIONALE = 6

export function choiceProblems(
  payload: JsonObject,
  around: Around
): FieldError[] {
  const believe = itemGridOf(payload.believe)
  const criteria = criteriaOf(payload)
  const weight = totalWeightOf(criteria)

  // Only of the concepts there are: what was scored for a removed one counts nowhere.
  const concepts = tableOf(around.records[CONCEPT_SYNTHESIS], "concepts").map(
    (row) => textIn(row, "id")
  )

  return [
    ...criteriaIds.flatMap((id, row): FieldError[] => {
      const isSure = concepts.some(
        (concept) =>
          (number.parse(believe.cells[concept]?.[id]?.confidence) ?? 0) >=
          NEEDS_EVIDENCE
      )

      return isSure && text.parse(believe.own[id]?.evidence).trim() === ""
        ? [
            {
              field: "believe",
              row,
              column: "evidence",
              message: "Say what the confidence is based on.",
            },
          ]
        : []
    }),
    ...criteria.flatMap(({ weight, rationale }, row): FieldError[] => [
      ...(weight === 0
        ? [
            {
              field: "pugh",
              row,
              column: "weight",
              message: "The weight must be more than 0.",
            },
          ]
        : []),
      ...(rationale.length < SHORTEST_RATIONALE
        ? [
            {
              field: "pugh",
              row,
              column: "rationale",
              message: "Say why the scores differ.",
            },
          ]
        : []),
    ]),
    ...(weight === FULL_WEIGHT
      ? []
      : [
          {
            field: "pugh",
            message: `The weights total ${weightText(weight)}. They must total 100%.`,
          },
        ]),
  ]
}

// ---- What the checks say ----

export { believeText, isFull, totalText }

// A score under its limit, with as many decimals as it takes to see that: 0.7996 and
// not 0.800.
export const scoreBelow = (score: number, limit: number) => {
  const shown = decimalText(score, 3)

  return Number(shown) < limit ? shown : numberText(score, 3)
}
