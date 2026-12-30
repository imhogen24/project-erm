import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { textOf } from "@/lib/cell-values"
import { firstById } from "@/lib/first-by-id"
import { tableOf, type GateWork } from "@/lib/gate"
import {
  batchesAllowed,
  goodAllowed,
  lossAllowed,
  shiftAllowed,
  sumOfAll,
  type AtStations,
} from "@/lib/line-capacity"
import { percentText } from "@/lib/process-steps"
import { numberText } from "@/lib/project-limits"
import {
  amountText,
  isBelowTargetOee,
  limitationCounts,
  NOTHING,
  numberIn,
  outOfRows,
  targetOeeText,
  timedLine,
  type TimedStation,
} from "@/lib/timed-line"
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"
import { trialKeys } from "@/workbooks/03B/columns"

// What P2.1 and P2.2 show as they are typed: the numbers of lib/timed-line.ts as people
// read them, and what is wrong beyond the cells' own rules.

const withScreen = (
  { records }: GateWork,
  toolId: string,
  values: JsonObject
): GateWork["records"] => ({ ...records, [toolId]: values })

// "48 min, WS-05".
const atText = (
  at: AtStations | undefined,
  textOf: (value: number) => string
) => (at ? [textOf(at.value), ...at.ids].join(", ") : NOTHING)

// The totals of P2.1. The run times come from the trials of P2.2 as they are saved.
export function basisTotals(values: JsonObject, around: GateWork): JsonObject {
  const { takt, stations, figures } = timedLine(
    withScreen(around, CAPACITY_BASIS, values)
  )

  const sum = (valueOf: (station: TimedStation) => number | undefined) =>
    amountText(sumOfAll(stations, valueOf))

  return {
    netTime: amountText(takt.netTime),
    shiftHours: amountText(takt.shiftHours),
    shiftOutput: amountText(takt.shiftOutput),
    batches: amountText(takt.batches),
    takt: amountText(takt.takt),
    taktRate: amountText(takt.taktRate),
    stations: stations.map(({ mean, cycle, check }) => ({
      run: amountText(mean),
      cycle: amountText(cycle),
      check: check ?? NOTHING,
    })),
    totalRun: sum(({ mean }) => mean),
    totalSetup: sum(({ setup }) => setup),
    totalDowntime: sum(({ downtime }) => downtime),
    totalWait: sum(({ wait }) => wait),
    longestCycle: atText(
      figures.longestCycle,
      (cycle) => `${amountText(cycle)} min`
    ),
    downtimeIncluded: outOfRows(
      stations.filter(({ hasDowntime }) => hasDowntime).length,
      stations.length
    ),
  }
}

// The totals of P2.2. The stations, the net time and the batch size come from P2.1.
export function studyTotals(values: JsonObject, around: GateWork): JsonObject {
  const records = withScreen(around, TIME_STUDY, values)
  const { takt, stations, figures } = timedLine(records)
  const { limits } = around
  const found = new Map(stations.map((station) => [station.id, station]))

  // The cells of each row that is there, by its station.
  const text = z.string().catch("")

  const rowsOf = (
    table: string,
    cellsOf: (station: TimedStation) => JsonObject
  ) =>
    tableOf(values, table).map(({ id }) => {
      const station = found.get(text.parse(id))

      return station ? { station: station.name, ...cellsOf(station) } : {}
    })

  const lowest = figures.lowestOee
  const logged = limitationCounts(records)

  const againstTarget = () => {
    if (!lowest) {
      return NOTHING
    }

    return isBelowTargetOee(lowest.value, limits) ? "Below target" : "On target"
  }

  return {
    trials: rowsOf("trials", ({ mean, spread, flag }) => ({
      mean: amountText(mean),
      spread: percentText(spread),
      flag: flag ?? NOTHING,
    })),
    oee: rowsOf("oee", ({ availability, performance, quality, oee }) => ({
      planned: amountText(takt.netTime),
      availability: percentText(availability),
      performance: percentText(performance),
      quality: percentText(quality),
      oee: percentText(oee),
    })),
    fewestBatches: amountText(figures.fewestBatches),
    outputNow: amountText(figures.outputNow),
    capacity: amountText(figures.capacity),
    lowestOee: atText(lowest, percentText),
    averageOee: percentText(figures.averageOee),
    targetOee: targetOeeText(limits),
    againstTarget: againstTarget(),
    limitationsLogged: outOfRows(logged.logged, logged.all),
  }
}

export const capacityMessages = {
  shift: "Enter a number above 0, up to 1,440.",
  breaks: "Enter 0 or more, and less than the shift.",
  // The words of the engine for a number that must be positive.
  above0: "Must be more than 0",
  minutes: "Enter 0 or more minutes.",
  noDowntime: "Enter the setup time or the downtime.",
  notIncluded: "Include the downtime, then pick Yes.",
  batchesRun: "Enter a whole number above 0.",
} as const

const lossMessage = (netTime: number | undefined) =>
  netTime === undefined
    ? "Enter 0 or more, and less than the net time."
    : `Enter 0 or more, and less than the net time of ${amountText(netTime)} min.`

const goodMessage = (batches: number | undefined) =>
  batches === undefined
    ? "Enter a whole number of 0 or more."
    : `Enter a whole number from 0 to ${numberText(batches)}.`

const MOST = 100

// With one decimal, or with all it has where one would read as 100.0%.
export function performanceText(performance: number): string {
  const short = percentText(performance)

  return short === percentText(MOST) ? `${numberText(performance)}%` : short
}

const performanceMessage = (performance: number) =>
  `Performance is ${performanceText(performance)}, above 100%. Check the ideal cycle and the batches.`

export const isTooFast = ({ performance }: Pick<TimedStation, "performance">) =>
  performance !== undefined && performance > MOST

type Found = [column: string, message: string]

const inRows = (
  values: JsonObject,
  field: string,
  problemsOf: (row: JsonObject) => Found[]
): FieldError[] =>
  tableOf(values, field).flatMap((row, index) =>
    problemsOf(row).map(([column, message]) => ({
      field,
      row: index,
      column,
      message,
    }))
  )

const notAbove0 = (row: JsonObject, column: string): Found[] =>
  (numberIn(row, column) ?? 1) <= 0 ? [[column, capacityMessages.above0]] : []

export function basisProblems(values: JsonObject): FieldError[] {
  const shift = numberIn(values, "shift")
  const breaks = numberIn(values, "breaks")
  const longest = shiftAllowed(shift) ?? Infinity

  const single: Found[] = [
    ...(shift !== undefined && shiftAllowed(shift) === undefined
      ? [["shift", capacityMessages.shift] satisfies Found]
      : []),
    ...(breaks !== undefined && (breaks < 0 || breaks >= longest)
      ? [["breaks", capacityMessages.breaks] satisfies Found]
      : []),
    ...notAbove0(values, "throughput"),
    ...notAbove0(values, "batch"),
  ]

  return [
    ...single.map(([field, message]) => ({ field, message })),
    ...inRows(values, "stations", (row) => [
      ...["setup", "downtime", "wait"].flatMap((column): Found[] =>
        (numberIn(row, column) ?? 0) < 0
          ? [[column, capacityMessages.minutes]]
          : []
      ),
      ...(numberIn(row, "setup") === 0 && numberIn(row, "downtime") === 0
        ? [["setup", capacityMessages.noDowntime] satisfies Found]
        : []),
      ...(row.isIncluded === "No"
        ? [["isIncluded", capacityMessages.notIncluded] satisfies Found]
        : []),
    ]),
  ]
}

export function studyProblems(
  values: JsonObject,
  around: GateWork
): FieldError[] {
  const { takt, stations } = timedLine(withScreen(around, TIME_STUDY, values))
  const { netTime } = takt
  const stationById = firstById(stations)

  return [
    ...inRows(values, "trials", (row) =>
      trialKeys.flatMap((key) => notAbove0(row, key))
    ),
    ...inRows(values, "oee", (row) => {
      const loss = numberIn(row, "loss")
      const run = numberIn(row, "batchesRun")
      const good = numberIn(row, "goodBatches")
      const batches = batchesAllowed(run)
      const station = stationById.get(textOf(row.id) ?? "")

      return [
        ...(loss !== undefined && lossAllowed(loss, netTime) === undefined
          ? [["loss", lossMessage(netTime)] satisfies Found]
          : []),
        ...notAbove0(row, "ideal"),
        ...(station?.performance !== undefined && isTooFast(station)
          ? [["ideal", performanceMessage(station.performance)] satisfies Found]
          : []),
        ...(run !== undefined && batches === undefined
          ? [["batchesRun", capacityMessages.batchesRun] satisfies Found]
          : []),
        ...(good !== undefined && goodAllowed(good, batches) === undefined
          ? [["goodBatches", goodMessage(batches)] satisfies Found]
          : []),
      ]
    }),
  ]
}
