import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import { numberText, rounded } from "@/lib/project-limits"
import { REQS_AND_CONSTRAINTS } from "@/lib/tool-id"

import { NO, OPEN, rowStates, YES, type RegisterTable } from "../settled-tables"
import {
  approaches,
  BASELINE,
  CONDITIONAL,
  MET,
  NOT_MET,
  PRIMARY,
  requirements,
} from "./requirement-tables"
import { gaps, levelIn, subsystems } from "./subsystem-tables"
import {
  CAPACITY,
  costs,
  FAIL,
  PASS,
  readiness,
  VERIFIED,
} from "./trade-tables"

// The sums of P5.1 to P5.3. The page works them out from what is typed, and the server
// and the checks from what is saved, all with these. Nothing is rounded to what is shown
// before it is compared.

type Payload = JsonObject | undefined

export const NOTHING = "-"

export const NEVER = "Never"

const written = z.string().catch("")

const textIn = (row: JsonObject | undefined, key: string) =>
  written.parse(row?.[key]).trim()

const above0 = z.number().positive().optional().catch(undefined)

const from0 = z.number().min(0).optional().catch(undefined)

const shownOr = <Value>(
  value: Value | undefined,
  text: (value: Value) => string
) => (value === undefined ? NOTHING : text(value))

// Adding 0 makes a minus zero plain.
export const figureText = (value: number) => numberText(rounded(value) + 0)

const twoDecimals = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export const decimalText = (value: number) => twoDecimals.format(rounded(value))

// "5 of 6": the finished rows that also pass, of all rows.
export function countOf(
  table: RegisterTable,
  payload: Payload,
  passes: (row: JsonObject) => boolean
): string {
  const rows = tableOf(payload, table.field.key)

  const passed = rowStates(table, payload).filter(
    ({ isFinished }, index) => isFinished && passes(rows[index]!)
  )

  return `${passed.length} of ${rows.length}`
}

// ---- P5.1 ----

export const isBlocker = ({ status, blocker }: JsonObject) =>
  status === NOT_MET || blocker === YES

export const requirementValues = (payload: JsonObject): JsonObject => ({
  [requirements.count.key]: countOf(
    requirements,
    payload,
    ({ status }) => status === MET || status === CONDITIONAL
  ),
  // A row that is both counts once.
  blockers: String(
    tableOf(payload, requirements.field.key).filter(isBlocker).length
  ),
})

// The one approach with this choice, undefined for none and for more than one.
export function onlyApproach(
  payload: Payload,
  choice: typeof PRIMARY | typeof BASELINE
): JsonObject | undefined {
  const chosen = tableOf(payload, approaches.field.key).filter(
    ({ selected }) => selected === choice
  )

  return chosen.length === 1 ? chosen[0] : undefined
}

// ---- P5.2 ----

function assessedText(payload: Payload): string {
  const primary = onlyApproach(payload, PRIMARY)

  return (
    `${textIn(primary, "id")} ${textIn(primary, "concept")}`.trim() || NOTHING
  )
}

export const gapOf = (row: JsonObject) => {
  const current = levelIn(row, "current")
  const target = levelIn(row, "target")

  return current === undefined || target === undefined
    ? undefined
    : target - current
}

// The mean levels of the finished rows, undefined while there is none.
export function averageLevels(payload: Payload) {
  const states = rowStates(subsystems, payload)

  const finished = tableOf(payload, subsystems.field.key).filter(
    (_, index) => states[index]!.isFinished
  )

  const meanOf = (column: "current" | "target") =>
    finished.length === 0
      ? undefined
      : rounded(
          finished.reduce((sum, row) => sum + levelIn(row, column)!, 0) /
            finished.length
        )

  return { current: meanOf("current"), target: meanOf("target") }
}

export function subsystemValues(
  payload: JsonObject,
  { records }: Pick<GateWork, "records">
): JsonObject {
  const average = averageLevels(payload)

  return {
    assessedApproach: assessedText(records[REQS_AND_CONSTRAINTS]),
    [subsystems.field.key]: tableOf(payload, subsystems.field.key).map(
      (row) => ({ ...row, gap: shownOr(gapOf(row), String) })
    ),
    averageCurrentTrl: shownOr(average.current, decimalText),
    averageTargetTrl: shownOr(average.target, decimalText),
    [subsystems.count.key]: countOf(
      subsystems,
      payload,
      (row) => (gapOf(row) ?? 0) > 0
    ),
    [gaps.count.key]: countOf(gaps, payload, ({ status }) => status !== OPEN),
  }
}

// ---- P5.3 ----

export type ApproachCost = {
  // SOL-01 and its concept.
  id: string
  concept: string
  capex?: number
  // CAPEX over the project's ceiling, below 0 when it is under it.
  delta?: number
  isWithinCap?: boolean
  // The fuel for a tonne, and for a year at the target capacity.
  fuel?: number
  annual?: number
  // What a year costs less than with the baseline.
  savings?: number
  // In years. Nothing on the baseline, which saves nothing against itself.
  payback?: number | typeof NEVER
}

export const capacityOf = (study: Payload) => above0.parse(study?.[CAPACITY])

// The costs of each approach of P5.1, in its order. The fuel cost is found on P5.3 by
// the approach's ID: an approach added since P5.3 was saved has none yet, and one that
// was removed is not here.
export function approachCosts(
  { records, limits }: GateWork,
  study: Payload
): ApproachCost[] {
  const screen = records[REQS_AND_CONSTRAINTS]
  const capacity = capacityOf(study)
  const ceiling = limits.capex_ceiling

  const fuels = new Map(
    tableOf(study, costs.key).map((row) => [
      textIn(row, "id"),
      from0.parse(row.fuel),
    ])
  )

  const annualOf = (id: string) => {
    const fuel = fuels.get(id)

    return fuel === undefined || capacity === undefined
      ? undefined
      : rounded(fuel * capacity)
  }

  const baseline = onlyApproach(screen, BASELINE)
  const baselineId = baseline && textIn(baseline, "id")
  const compared = baselineId === undefined ? undefined : annualOf(baselineId)

  return tableOf(screen, approaches.field.key).map((row) => {
    const id = textIn(row, "id")
    const capex = above0.parse(row.capex)
    const annual = annualOf(id)

    const delta =
      capex === undefined || ceiling === null
        ? undefined
        : rounded(capex - ceiling)

    const savings =
      annual === undefined || compared === undefined
        ? undefined
        : rounded(compared - annual)

    const payback =
      id === baselineId || capex === undefined || savings === undefined
        ? undefined
        : savings > 0
          ? rounded(capex / savings)
          : NEVER

    return {
      id,
      concept: textIn(row, "concept"),
      capex,
      delta,
      isWithinCap: delta === undefined ? undefined : delta <= 0,
      fuel: fuels.get(id),
      annual,
      savings,
      payback,
    }
  })
}

// Nothing is said of a row nobody has written in, so a new screen opens with no red.
export function gateText(row: JsonObject): string {
  const { status } = row

  if (status === VERIFIED || status === CONDITIONAL) {
    return PASS
  }

  const isWritten = readiness.field.columns.some(
    ({ key, numbered, systemFilled }) =>
      key !== "status" && !numbered && !systemFilled && textIn(row, key) !== ""
  )

  return isWritten ? FAIL : NOTHING
}

export function tradeValues(payload: JsonObject, work: GateWork): JsonObject {
  const found = new Map(
    approachCosts(work, payload).map((each) => [each.id, each])
  )

  return {
    [costs.key]: tableOf(payload, costs.key).map((row): JsonObject => {
      const each = found.get(textIn(row, "id"))

      return {
        ...row,
        concept: each?.concept || NOTHING,
        capex: shownOr(each?.capex, figureText),
        delta: shownOr(each?.delta, figureText),
        annual: shownOr(each?.annual, figureText),
        savings: shownOr(each?.savings, figureText),
        payback: shownOr(each?.payback, (years) =>
          years === NEVER ? NEVER : decimalText(years)
        ),
        withinCap: shownOr(each?.isWithinCap, (isWithin) =>
          isWithin ? YES : NO
        ),
      }
    }),
    [readiness.field.key]: tableOf(payload, readiness.field.key).map((row) => ({
      ...row,
      gate: gateText(row),
    })),
    [readiness.count.key]: countOf(
      readiness,
      payload,
      (row) => gateText(row) === PASS
    ),
  }
}
