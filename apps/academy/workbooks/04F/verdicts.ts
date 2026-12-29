import type { JsonObject } from "@imhogen/engine/db/schema"

import { resultText } from "@/lib/calculations"
import { firstById } from "@/lib/first-by-id"
import { tableOf, type GateWork } from "@/lib/gate"
import { parameterNumbers } from "@/lib/parameter-numbers"
import { rounded, startingLimits } from "@/lib/project-limits"
import { BETWEEN, AT_LEAST } from "@/lib/spec-lists"
import {
  inUnit,
  meetsTarget,
  targetIn,
  targetText,
  type Target,
} from "@/lib/spec-targets"
import { DOE_PLAN, RAW_TEST_DATA } from "@/lib/tool-id"

import { rowStates } from "../settled-tables"
import {
  derived,
  factors,
  hypotheses,
  IF_REFUTED,
  JUDGED_ON,
  levelsOf,
  measures,
  RESPONSE,
  RUNS_JUDGED,
  textOf,
} from "./doe-tables"
import { plannedRuns, runsByLevel, runsJudgedIn } from "./doe-values"
import { loggedRuns } from "./raw-data-values"
import { VALID } from "./run-log-table"

// What the tests say of the plan of P6.1: the verdict on each hypothesis, the outcome of
// them all and the main effects. All are pure functions of the saved records of 04F, and
// the one place that says so: P6.4, the checks, the result of the phase and the phases
// after it read them here. Only runs with the Data Status Valid count.

export const SUPPORTED = "Supported"

export const REFUTED = "Refuted"

export const NO_VERDICT = "No verdict"

export const IDEA_SUPPORTED = "Idea supported"

export const PARTLY_SUPPORTED = "Idea partly supported"

export const DISPROVED = "Idea disproved"

const NOTHING = "-"

// One run alone says nothing of how the next would turn out.
export const LEAST_RUNS = 2

type Records = GateWork["records"]

export type Verdict = typeof SUPPORTED | typeof REFUTED | typeof NO_VERDICT

type Response = { id: string; name: string; unit: string }

// The runs of P6.3 that count. The limits only say what is wrong in a run, and nothing
// here asks that.
const validRuns = (records: Records) =>
  loggedRuns(records[RAW_TEST_DATA], {
    records,
    limits: startingLimits,
  }).filter(({ status }) => status === VALID)

type Runs = ReturnType<typeof validRuns>

// The numbers of a response in the runs that have one.
const valuesIn = (runs: Runs, response: string) =>
  runs.flatMap(({ values }) => values.get(response) ?? [])

// The runs of some IDs, in the order of those.
const runsAmong = (
  runs: ReadonlyMap<string, Runs[number]>,
  ids: readonly string[]
) => ids.flatMap((id) => runs.get(id) ?? [])

const numbersOf = (values: readonly number[]) =>
  parameterNumbers(values.map((value) => ({ value, unit: "" })))

// What a hypothesis may be about: a measured response or a worked-out one, by its ID.
function responsesIn(plan: JsonObject | undefined): Map<string, Response> {
  const rows = [
    ...tableOf(plan, measures.field.key).filter(
      (row) => textOf(row, "role") === RESPONSE
    ),
    ...tableOf(plan, derived.field.key),
  ]

  return new Map(
    rows.map((row) => {
      const id = textOf(row, "id")

      return [id, { id, name: textOf(row, "name"), unit: textOf(row, "unit") }]
    })
  )
}

// ---- The verdicts ----

export type Judged = {
  id: string
  // Undefined while none is picked, or once it was removed.
  response: Response | undefined
  // "High level of FAC-01".
  runs: string
  // "Every run: At most 12 % WB".
  target: string
  // Of the runs it is judged on, those that are Valid and have a number.
  used: number
  planned: number
  mean: number | undefined
  lowest: number | undefined
  highest: number | undefined
  // The number that is judged, or both ends of the runs for Between.
  found: number[]
  // "11.70 % WB".
  foundText: string
  ifRefuted: string
  isComplete: boolean
  verdict: Verdict
}

// What the runs of a hypothesis measured of its response.
type Measured = {
  count: number
  mean?: number
  spread?: number
  lowest?: number
  highest?: number
}

function measuredOf(values: readonly number[]): Measured {
  const { mean, spread } = numbersOf(values)

  return values.length === 0
    ? { count: 0 }
    : {
        count: values.length,
        mean,
        spread,
        lowest: Math.min(...values),
        highest: Math.max(...values),
      }
}

// The numbers a target is compared with. For every run, only an end of them can miss it.
function judgedNumbers(
  judgedOn: string,
  { comparison }: Target,
  { mean, spread, lowest, highest }: Measured
): number[] {
  if (
    mean === undefined ||
    spread === undefined ||
    lowest === undefined ||
    highest === undefined
  ) {
    return []
  }

  switch (judgedOn) {
    case JUDGED_ON.every:
      return comparison === BETWEEN
        ? [lowest, highest]
        : [comparison === AT_LEAST ? lowest : highest]
    case JUDGED_ON.mean:
      return [mean]
    case JUDGED_ON.difference:
      return [highest - lowest]
    case JUDGED_ON.deviation:
      return [spread]
    default:
      return []
  }
}

// At least two decimals and at most three, so the numbers of a column line up.
export function numberShown(value: number | undefined): string {
  if (value === undefined) {
    return NOTHING
  }

  const [whole, decimals = ""] = resultText(value).split(".")

  return `${whole}.${decimals.padEnd(2, "0")}`
}

// One that only misses the target in a later decimal is shown with all it was judged with,
// so that 4.2004 never reads as the 4.20 that is allowed.
const judgedShown = (value: number, target: Target) =>
  meetsTarget(target, Number(numberShown(value))) === meetsTarget(target, value)
    ? numberShown(value)
    : String(value)

function runsText(hypothesis: JsonObject): string {
  const judged = textOf(hypothesis, "runs")

  return judged === RUNS_JUDGED.low || judged === RUNS_JUDGED.high
    ? `${judged} of ${textOf(hypothesis, "levelOf") || NOTHING}`
    : judged || NOTHING
}

// Every hypothesis of P6.1 with what the tests say of it, in the order of the plan.
export function verdictsOf(records: Records): Judged[] {
  const plan = records[DOE_PLAN]
  const responses = responsesIn(plan)
  const states = rowStates(hypotheses, plan)
  const valid = firstById(validRuns(records))
  const runsJudged = runsJudgedIn(plan)
  // Hypotheses on the same runs get the same list of them, so each response is read once
  // for a list, however many hypotheses there are.
  const measuredOn = new Map<readonly string[], Map<string, Measured>>()

  const measuredIn = (planned: readonly string[], response: string) => {
    const held = measuredOn.get(planned) ?? new Map<string, Measured>()

    const measured =
      held.get(response) ??
      measuredOf(valuesIn(runsAmong(valid, planned), response))

    held.set(response, measured)
    measuredOn.set(planned, held)

    return measured
  }

  return tableOf(plan, hypotheses.field.key).map((row, index): Judged => {
    const response = responses.get(textOf(row, "response"))
    const unit = response?.unit ?? ""
    const target = targetIn(row)
    const judgedOn = textOf(row, "judgedOn")
    const planned = runsJudged(row)
    const measured = measuredIn(planned, response?.id ?? "")
    const { count, mean, lowest, highest } = measured
    const { isFinished } = states[index]!

    const found =
      isFinished && count >= LEAST_RUNS
        ? judgedNumbers(judgedOn, target, measured).map(rounded)
        : []

    const verdict =
      found.length === 0
        ? NO_VERDICT
        : found.every((value) => meetsTarget(target, value))
          ? SUPPORTED
          : REFUTED

    return {
      id: textOf(row, "id"),
      response,
      runs: runsText(row),
      target: `${judgedOn || NOTHING}: ${targetText(target, unit)}`,
      used: count,
      planned: planned.length,
      mean: mean === undefined ? undefined : rounded(mean),
      lowest: lowest === undefined ? undefined : rounded(lowest),
      highest: highest === undefined ? undefined : rounded(highest),
      found,
      foundText:
        found.length === 0
          ? NOTHING
          : inUnit(
              found.map((value) => judgedShown(value, target)).join(" to "),
              unit
            ),
      ifRefuted: textOf(row, "ifRefuted") || NOTHING,
      isComplete: isFinished,
      verdict,
    }
  })
}

// "4 of 4", never out of fewer than there must be, so that a short plan explains itself.
export const supportedText = (all: readonly Judged[]) =>
  `${all.filter(({ verdict }) => verdict === SUPPORTED).length} of ${Math.max(all.length, hypotheses.least)}`

const refutedIn = (all: readonly Judged[]) =>
  all.filter(({ verdict }) => verdict === REFUTED)

const disprovingIn = (all: readonly Judged[]) =>
  refutedIn(all).filter(({ ifRefuted }) => ifRefuted === IF_REFUTED.disproves)

// What the verdicts say of the idea, undefined while one is missing. The team set which
// hypotheses the idea depends on before it tested.
export function outcomeOf(all: readonly Judged[]): string | undefined {
  if (all.length === 0 || all.some(({ verdict }) => verdict === NO_VERDICT)) {
    return undefined
  }

  if (disprovingIn(all).length > 0) {
    return DISPROVED
  }

  return refutedIn(all).length > 0 ? PARTLY_SUPPORTED : IDEA_SUPPORTED
}

// "Refuted: EXP-01, EXP-02", or undefined for none.
const refutedText = (all: readonly Judged[]) =>
  all.length === 0
    ? undefined
    : `${REFUTED}: ${all.map(({ id }) => id).join(", ")}`

// What the check says beside a pass, so the supervisor sees a refuted hypothesis at once.
export function refutedNote(all: readonly Judged[]): string | undefined {
  const refuted = refutedText(refutedIn(all))
  const outcome = outcomeOf(all)

  return refuted && [refuted, outcome].filter(Boolean).join(". ").concat(".")
}

// The hypotheses that disprove the idea, "Refuted: EXP-01". Undefined while it stands.
export function disprovedBy(records: Records): string | undefined {
  const all = verdictsOf(records)

  return outcomeOf(all) === DISPROVED
    ? refutedText(disprovingIn(all))
    : undefined
}

// ---- The main effects ----

export type Effect = {
  factor: { id: string; name: string }
  response: Response
  low: number | undefined
  center: number | undefined
  high: number | undefined
  // From low to high.
  effect: number | undefined
}

// How much each response that a hypothesis names changes with each factor: the mean over
// the valid runs that were planned at each of its levels.
export function mainEffects(records: Records): Effect[] {
  const plan = records[DOE_PLAN]
  const responses = responsesIn(plan)
  const valid = firstById(validRuns(records))

  const plannedAt = runsByLevel(
    plannedRuns(plan).filter(({ isFinished }) => isFinished)
  )

  const named = [
    ...new Set(
      tableOf(plan, hypotheses.field.key).map((row) => textOf(row, "response"))
    ),
  ].flatMap((id) => responses.get(id) ?? [])

  return tableOf(plan, factors.field.key).flatMap((row) => {
    const factor = { id: textOf(row, "id"), name: textOf(row, "name") }
    const levels = levelsOf(row)

    const runsAt = (level: number | undefined) =>
      runsAmong(
        valid,
        plannedAt(factor.id, level).map(({ id }) => id)
      )

    const atLow = runsAt(levels?.low)
    const atCenter = runsAt(levels?.center)
    const atHigh = runsAt(levels?.high)

    return named.map((response): Effect => {
      const meanAt = (level: number | undefined, at: Runs) => {
        const { mean } = numbersOf(valuesIn(at, response.id))

        return level === undefined || mean === undefined
          ? undefined
          : rounded(mean)
      }

      const low = meanAt(levels?.low, atLow)
      const center = meanAt(levels?.center, atCenter)
      const high = meanAt(levels?.high, atHigh)

      return {
        factor,
        response,
        low,
        center,
        high,
        // Of the means as they are rounded, so that it is what they say.
        effect:
          low === undefined || high === undefined
            ? undefined
            : rounded(high - low),
      }
    })
  })
}
