import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridCellKey, itemGridOf } from "@imhogen/engine/fields/item-grid"
import type { FieldError } from "@imhogen/engine/records/validate"

import { firstById } from "@/lib/first-by-id"
import { tableOf } from "@/lib/gate"
import { numbersByRow } from "@/lib/grid-numbers"
import { rounded } from "@/lib/project-limits"

import { rowStates } from "../settled-tables"
import {
  derived,
  factors,
  hypotheses,
  LEVEL,
  LEVELS,
  levelsOf,
  measures,
  numberOf,
  runs,
  RUNS_JUDGED,
  textOf,
  wrongInDerived,
  wrongInFactor,
  wrongInHypothesis,
  wrongInMeasure,
  wrongInRun,
  type Levels,
  type PlanTable,
} from "./doe-tables"

// What the app works out of the plan on P6.1, and what is wrong in it: pure functions of
// its answers. The screen shows them as people type, the checks of the phase work them
// out again, and the screens after it read the runs with them. None of it is stored.

const NOTHING = "-"

type Payload = JsonObject | undefined

type Sign = "-" | "0" | "+"

type Factor = { id: string; levels: Levels | undefined }

export type PlannedRun = {
  id: string
  // By the factor's ID, what was typed.
  levels: ReadonlyMap<string, number>
  // Which of its three levels each factor has, in the order of the table. Undefined
  // while a level is missing or is none of them.
  signs: Sign[] | undefined
  isFactorial: boolean
  isCenter: boolean
  // 1 or more, once it is typed.
  replicates: number | undefined
  // Whether everything of it is typed and right.
  isFinished: boolean
}

const factorsIn = (payload: Payload): Factor[] =>
  tableOf(payload, factors.field.key).map((row) => ({
    id: textOf(row, "id"),
    levels: levelsOf(row),
  }))

function signOf(levels: Levels, level: number): Sign | undefined {
  if (level === levels.low) {
    return "-"
  }

  if (level === levels.center) {
    return "0"
  }

  return level === levels.high ? "+" : undefined
}

// Every run of the plan, in the order the tests are done.
export function plannedRuns(payload: Payload): PlannedRun[] {
  const all = factorsIn(payload)
  const factorById = firstById(all)

  const levelsIn = numbersByRow(
    itemGridOf(payload?.[LEVELS]).cells,
    factorById.keys(),
    LEVEL
  )

  const states = rowStates(runs, payload)

  return tableOf(payload, runs.field.key).map((row, index) => {
    const id = textOf(row, "id")

    const levels = new Map(
      [...levelsIn(id)].map(([factor, level]) => [factor, rounded(level)])
    )

    const found = [...levels].flatMap(([factor, level]) => {
      const known = factorById.get(factor)?.levels

      return known ? (signOf(known, level) ?? []) : []
    })

    const signs =
      all.length > 0 && found.length === all.length ? found : undefined

    const isFinished = states[index]!.isFinished && signs !== undefined

    return {
      id,
      levels,
      signs,
      isFactorial: signs?.every((sign) => sign !== "0") ?? false,
      isCenter: signs?.every((sign) => sign === "0") ?? false,
      replicates:
        wrongInRun(row).length === 0 ? numberOf(row, "replicates") : undefined,
      isFinished,
    }
  })
}

// "Factorial (- + -)", "Center Point (0 0 0)" or "Other (- 0 +)".
export function runType({ signs, isFactorial, isCenter }: PlannedRun): string {
  if (!signs) {
    return NOTHING
  }

  const name = isFactorial ? "Factorial" : isCenter ? "Center Point" : "Other"

  return `${name} (${signs.join(" ")})`
}

// The place of each run in the standard order: the combinations of low and high first,
// where the first factor changes with every run, then the center points in the order of
// the table. None for any other run.
export function standardOrders(
  planned: readonly PlannedRun[]
): (number | undefined)[] {
  let centers = 0

  return planned.map((run) => {
    const { signs, isFactorial, isCenter } = run

    if (!signs) {
      return undefined
    }

    if (isCenter) {
      centers += 1

      return 2 ** signs.length + centers
    }

    return isFactorial
      ? signs.reduce(
          (sum, sign, index) => sum + (sign === "+" ? 2 ** index : 0),
          1
        )
      : undefined
  })
}

export type PlanTotals = {
  runs: number
  replicates: number
  centers: number
  // The different combinations of low and high, and how many there can be: undefined
  // while a factor has no levels yet.
  covered: number
  combinations: number | undefined
}

export function planTotals(payload: Payload): PlanTotals {
  const planned = plannedRuns(payload).filter(({ isFinished }) => isFinished)
  const all = factorsIn(payload)

  return {
    runs: planned.length,
    replicates: planned.reduce((sum, run) => sum + (run.replicates ?? 0), 0),
    centers: planned.filter(({ isCenter }) => isCenter).length,
    covered: new Set(
      planned.flatMap(({ isFactorial, signs }) =>
        isFactorial ? signs!.join("") : []
      )
    ).size,
    combinations:
      all.length > 0 && all.every(({ levels }) => levels)
        ? 2 ** all.length
        : undefined,
  }
}

// The runs planned at a level of a factor, in the order of the plan. Each run is read
// once, however many factors are asked for.
export function runsByLevel(
  planned: readonly PlannedRun[]
): (factor: string, level: number | undefined) => readonly PlannedRun[] {
  const byFactor = new Map<string, Map<number, PlannedRun[]>>()

  for (const run of planned) {
    for (const [factor, level] of run.levels) {
      const byLevel = byFactor.get(factor) ?? new Map<number, PlannedRun[]>()
      const among = byLevel.get(level) ?? []

      among.push(run)
      byLevel.set(level, among)
      byFactor.set(factor, byLevel)
    }
  }

  return (factor, level) =>
    level === undefined ? [] : (byFactor.get(factor)?.get(level) ?? [])
}

// The IDs of the finished runs each hypothesis is judged on, in the order of the plan. It
// goes by the level that was planned, never by the one that was measured. P6.4 judges
// the results with it. The plan is read once, and hypotheses judged on the same runs get
// the very same list.
export function runsJudgedIn(
  payload: Payload
): (hypothesis: JsonObject) => readonly string[] {
  const finished = plannedRuns(payload).filter(({ isFinished }) => isFinished)
  const factorById = firstById(factorsIn(payload))
  const runsAt = runsByLevel(finished)
  const known = new Map<string, readonly string[]>()

  const runsOf = (judged: string, named: string): readonly string[] => {
    const levels = factorById.get(named)?.levels

    const runsJudged = () => {
      switch (judged) {
        case RUNS_JUDGED.all:
          return finished
        case RUNS_JUDGED.center:
          return finished.filter(({ isCenter }) => isCenter)
        case RUNS_JUDGED.low:
          return runsAt(named, levels?.low)
        case RUNS_JUDGED.high:
          return runsAt(named, levels?.high)
        default:
          return []
      }
    }

    return runsJudged().map(({ id }) => id)
  }

  return (hypothesis) => {
    const judged = textOf(hypothesis, "runs")
    const named = textOf(hypothesis, "levelOf")
    const key = JSON.stringify([judged, named])
    const held = known.get(key) ?? runsOf(judged, named)

    known.set(key, held)

    return held
  }
}

export function doePlanValues(payload: JsonObject): JsonObject {
  const planned = plannedRuns(payload)
  const orders = standardOrders(planned)
  const totals = planTotals(payload)

  return {
    [runs.field.key]: tableOf(payload, runs.field.key).map((row, index) => ({
      ...row,
      stdOrder: String(orders[index] ?? NOTHING),
      type: runType(planned[index]!),
    })),
    plannedRuns: String(totals.runs),
    totalReplicates: String(totals.replicates),
    combinationsCovered:
      totals.combinations === undefined
        ? NOTHING
        : `${totals.covered} of ${totals.combinations}`,
    centerPoints: String(totals.centers),
  }
}

// A level that is none of its factor's three.
function wrongLevels(payload: JsonObject): FieldError[] {
  const all = factorsIn(payload)

  return plannedRuns(payload).flatMap((run, row) =>
    all.flatMap(({ id, levels }) => {
      const level = run.levels.get(id)

      return levels && level !== undefined && !signOf(levels, level)
        ? [
            {
              field: LEVELS,
              row,
              column: gridCellKey(id, LEVEL),
              message: `Use ${levels.low}, ${levels.center} or ${levels.high}.`,
            },
          ]
        : []
    })
  )
}

const wrongIn = (
  { field }: PlanTable,
  payload: JsonObject,
  find: (row: JsonObject) => { column: string; message: string }[]
): FieldError[] =>
  tableOf(payload, field.key).flatMap((each, row) =>
    find(each).map((wrong) => ({ field: field.key, row, ...wrong }))
  )

export const doePlanProblems = (payload: JsonObject): FieldError[] => [
  ...wrongIn(factors, payload, wrongInFactor),
  ...wrongIn(measures, payload, wrongInMeasure),
  ...wrongIn(derived, payload, wrongInDerived),
  ...wrongIn(hypotheses, payload, wrongInHypothesis),
  ...wrongIn(runs, payload, wrongInRun),
  ...wrongLevels(payload),
]
