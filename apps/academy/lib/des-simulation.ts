import type { JsonObject } from "@imhogen/engine/db/schema"
import { keptColumnsOf, shownIds } from "@imhogen/engine/fields/kept-ids"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import {
  limitOf,
  numberText,
  rounded,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { amountText as wholeAmountText } from "@/lib/space-slp"
import { isRowStarted } from "@/lib/started-rows"
import { amountText } from "@/lib/timed-line"
import {
  CALIBRATION,
  CALIBRATIONS,
  calibrationTable,
  RECALIBRATE,
  SCENARIOS,
  scenarios,
  type CalibrationId,
} from "@/workbooks/03F/des-tables"
import { NOTHING, PASS } from "@/workbooks/03F/space-tables"
import { NO, rowStates, YES } from "@/workbooks/settled-tables"

// Whether a team's simulation can be trusted, and what its scenarios come to: what P6.3
// works out as it is typed, what CHK-05 and CHK-06 read, and what later phases read. Pure
// functions of the saved answers and the project's limits.

type Payload = JsonObject | undefined

// The numbers of the approved earlier phases, by the row they stand in. One that is not
// there is not known.
export type ApprovedFigures = Partial<Record<CalibrationId, number>>

const above0 = (value: number | undefined) =>
  value !== undefined && value > 0 ? value : undefined

const atLeast0 = (value: number | undefined) =>
  value !== undefined && value >= 0 ? value : undefined

const twoDecimals = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  // Never "-0.00".
  signDisplay: "negative",
})

// "2.39%", or "-" for what cannot be worked out yet.
export const percentText = (value: number | undefined) =>
  value === undefined ? NOTHING : `${twoDecimals.format(value)}%`

// |simulated - baseline| / baseline, in percent.
export function errorOf(
  baseline: number | undefined,
  simulated: number | undefined
): number | undefined {
  const known = above0(baseline)
  const found = atLeast0(simulated)

  if (known === undefined || found === undefined) {
    return undefined
  }

  const error = rounded((Math.abs(found - known) / known) * 100)

  return Number.isFinite(error) ? error : undefined
}

export const errorLimitOf = ({ simulation_error_limit: limit }: LimitsNow) =>
  limit ?? limitOf("simulation_error_limit").startsOn!

export const errorLimitText = (limits: LimitsNow) =>
  withUnit(limitOf("simulation_error_limit"), errorLimitOf(limits))

// ---- The calibration ----

export type CalibrationRow = {
  id: CalibrationId
  baseline?: number
  simulated?: number
  // In percent. Nothing without a baseline above 0, never 0 for an empty model.
  error?: number
  passes?: boolean
  // Every cell people type holds a valid answer.
  isComplete: boolean
}

export type Calibration = {
  rows: CalibrationRow[]
  largestError?: number
  // Whether all four rows are complete and on Pass. Until then no scenario proves anything.
  isCalibrated: boolean
}

export function calibrationOf(payload: Payload, limits: LimitsNow): Calibration {
  const saved = tableOf(payload, CALIBRATION)
  const finished = finishedRows(calibrationTable, payload)
  const limit = errorLimitOf(limits)

  const rows = CALIBRATIONS.map(({ id }, index): CalibrationRow => {
    const baseline = above0(numberOf(saved[index]?.baseline))
    const simulated = atLeast0(numberOf(saved[index]?.simulated))
    const error = errorOf(baseline, simulated)

    return {
      id,
      baseline,
      simulated,
      error,
      passes: error === undefined ? undefined : error <= rounded(limit),
      isComplete: finished[index] === true && error !== undefined,
    }
  })

  const errors = rows.flatMap(({ error }) => error ?? [])

  return {
    rows,
    largestError: errors.length === 0 ? undefined : Math.max(...errors),
    isCalibrated: rows.every(({ passes, isComplete }) => passes && isComplete),
  }
}

// ---- The scenarios ----

export type Scenario = {
  id: string
  // In kg/hr. Nothing for one that is missing or not above 0.
  throughput?: number
  // In percent, against the simulated throughput of CAL-01. Nothing while the model is
  // not calibrated.
  gain?: number
  // Nothing while the model is not calibrated or no target is set.
  meetsTarget?: boolean
  isStarted: boolean
  isComplete: boolean
}

export type Scenarios = {
  // Every row in its order, also one nobody has written in.
  rows: Scenario[]
  // The complete ones with the highest throughput, more than one when they are equal.
  best?: { ids: string[]; throughput: number }
}

const kept = keptColumnsOf([scenarios.field])[0]!

export function scenariosOf(payload: Payload, limits: LimitsNow): Scenarios {
  const saved = tableOf(payload, SCENARIOS)
  const states = rowStates(scenarios, payload)
  const { rows: calibrated, isCalibrated } = calibrationOf(payload, limits)
  const base = isCalibrated ? above0(calibrated[0]?.simulated) : undefined
  const target = limits.target_throughput

  // A row that was just added has the ID its save will give it, as the page shows it.
  const ids = shownIds(kept, saved, numberOf(payload?.lastScenario) ?? 0)

  const rows = saved.map((row, index): Scenario => {
    const throughput = above0(numberOf(row.throughput))

    const gain =
      base === undefined || throughput === undefined
        ? undefined
        : rounded(((throughput - base) / base) * 100)

    return {
      id: textOf(row.id) ?? ids[index] ?? "",
      throughput,
      gain: gain !== undefined && Number.isFinite(gain) ? gain : undefined,
      meetsTarget:
        !isCalibrated || target === null || throughput === undefined
          ? undefined
          : rounded(throughput) >= rounded(target),
      isStarted: isRowStarted(scenarios.field, row),
      isComplete:
        states[index]!.isFinished &&
        throughput !== undefined &&
        above0(numberOf(row.leadTime)) !== undefined,
    }
  })

  const complete = rows.flatMap(({ id, throughput, isComplete }) =>
    isComplete && throughput !== undefined
      ? [{ id, throughput: rounded(throughput) }]
      : []
  )

  if (!isCalibrated || complete.length === 0) {
    return { rows }
  }

  const highest = Math.max(...complete.map(({ throughput }) => throughput))

  return {
    rows,
    best: {
      ids: complete.flatMap(({ id, throughput }) =>
        throughput === highest ? [id] : []
      ),
      throughput: highest,
    },
  }
}

// How many of these are complete and meet the target.
export const onTarget = (rows: readonly Scenario[]) =>
  rows.filter(({ isComplete, meetsTarget }) => isComplete && meetsTarget).length

// ---- What is wrong beyond the cells' own rules ----

export const simulationProblems = (payload: Payload): FieldError[] =>
  tableOf(payload, CALIBRATION).flatMap(({ simulated }, row) =>
    (numberOf(simulated) ?? 0) < 0
      ? [
          {
            field: CALIBRATION,
            row,
            column: "simulated",
            message: "Enter 0 or more.",
          },
        ]
      : []
  )

// ---- What the screen shows ----

export function simulationValues(
  payload: JsonObject,
  { limits, approved = {} }: { limits: LimitsNow; approved?: ApprovedFigures }
): JsonObject {
  const calibration = calibrationOf(payload, limits)
  const { rows, best } = scenariosOf(payload, limits)
  const started = rows.filter(({ isStarted }) => isStarted)
  const target = limits.target_throughput

  return {
    [CALIBRATION]: calibration.rows.map(({ id, error, passes }) => ({
      approved: amountText(approved[id]),
      error: percentText(error),
      limit: errorLimitText(limits),
      result: passes === undefined ? NOTHING : passes ? PASS : RECALIBRATE,
    })),
    largestError: percentText(calibration.largestError),
    calibrated: `${
      calibration.rows.filter(({ passes, isComplete }) => passes && isComplete)
        .length
    } of ${calibration.rows.length}`,
    [SCENARIOS]: rows.map(({ gain, meetsTarget }) => ({
      gain: percentText(gain),
      target: wholeAmountText(target ?? undefined),
      meetsTarget:
        meetsTarget === undefined ? NOTHING : meetsTarget ? YES : NO,
    })),
    [scenarios.count.key]:
      calibration.isCalibrated && target !== null
        ? `${onTarget(started)} of ${started.length}`
        : NOTHING,
    bestScenario: best
      ? `${best.ids.join(", ")}, ${numberText(best.throughput)} kg/hr`
      : NOTHING,
  }
}
