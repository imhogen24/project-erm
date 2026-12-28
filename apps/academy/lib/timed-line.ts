import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import {
  cycleOf,
  from0,
  lineOf,
  oeeOf,
  studyOf,
  taktOf,
  type CycleFigures,
  type LineFigures,
  type Oee,
  type Study,
  type Takt,
} from "@/lib/line-capacity"
import { isFinished } from "@/lib/process-map"
import {
  limitOf,
  numberText,
  rounded,
  startingLimits,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"
import { limitationColumns, trialKeys } from "@/workbooks/03B/columns"
import { YES } from "@/workbooks/process-parts"

// The line of a project as the first two screens of 03B hold it, worked out. The screens
// read each other here, so what was typed for a station that was removed is in no number.

const text = z.string().trim().catch("")

const number = z.number().optional().catch(undefined)

export const numberIn = (row: JsonObject | undefined, key: string) =>
  number.parse(row?.[key])

export type TimedStation = Study &
  CycleFigures &
  Oee & {
    id: string
    name: string
    // As typed, in minutes for one batch, and left out when it is not allowed.
    setup?: number
    downtime?: number
    wait?: number
    batchesRun?: number
    // Whether every cell people type for it on P2.1 holds a valid answer.
    isComplete: boolean
  }

export type TimedLine = {
  takt: Takt
  stations: TimedStation[]
  figures: LineFigures
}

const byId = (rows: readonly JsonObject[]) =>
  new Map(rows.map((row) => [text.parse(row.id), row]))

export function timedLine(records: GateWork["records"]): TimedLine {
  const basis = records[CAPACITY_BASIS]
  const study = records[TIME_STUDY]
  const batch = numberIn(basis, "batch")

  const takt = taktOf({
    shift: numberIn(basis, "shift"),
    breaks: numberIn(basis, "breaks"),
    throughput: numberIn(basis, "throughput"),
    batch,
  })

  const trials = byId(tableOf(study, "trials"))
  const runs = byId(tableOf(study, "oee"))

  const stations = tableOf(basis, "stations").map((row): TimedStation => {
    const id = text.parse(row.id)
    const name = text.parse(row.name)
    const run = runs.get(id)
    const timed = studyOf(trialKeys.map((key) => numberIn(trials.get(id), key)))
    const setup = from0(numberIn(row, "setup"))
    const downtime = from0(numberIn(row, "downtime"))
    const wait = from0(numberIn(row, "wait"))
    const batchesRun = numberIn(run, "batchesRun")

    return {
      id,
      name,
      setup,
      downtime,
      wait,
      batchesRun,
      isComplete:
        name !== "" &&
        [setup, downtime, wait].every((minutes) => minutes !== undefined) &&
        text.parse(row.isIncluded) !== "",
      ...timed,
      ...cycleOf(
        {
          run: timed.mean,
          setup,
          downtime,
          isIncluded: row.isIncluded === YES,
        },
        takt.takt
      ),
      ...oeeOf({
        netTime: takt.netTime,
        loss: numberIn(run, "loss"),
        ideal: numberIn(run, "ideal"),
        batchesRun,
        goodBatches: numberIn(run, "goodBatches"),
      }),
    }
  })

  return {
    takt,
    stations,
    figures: lineOf(stations, { batch, shiftHours: takt.shiftHours }),
  }
}

// The limitations of P2.2: how many are finished, how many of those are logged, and the
// IDs of the rows that do not say Yes. One that names a removed station is not finished.
export function limitationCounts(records: GateWork["records"]) {
  // A list leaves out a station without a name.
  const known = new Set(
    timedLine(records).stations.flatMap(({ id, name }) =>
      name === "" || name.toUpperCase() === "N/A" ? [] : [id]
    )
  )

  const rows = tableOf(records[TIME_STUDY], "limitations")

  const finished = rows.filter(
    (row) =>
      isFinished(limitationColumns, row, { stations: known }) &&
      picksOf(text.parse(row.stations)).length > 0
  )

  return {
    all: rows.length,
    finished: finished.length,
    logged: finished.filter(({ isLogged }) => isLogged === YES).length,
    notLogged: rows
      .filter(({ isLogged }) => isLogged !== YES)
      .map(({ id }) => text.parse(id)),
  }
}

export const NOTHING = "-"

const twoDecimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

// Minutes, batches or kg/hr: "33.33", or "-" without one.
export const amountText = (amount: number | undefined) =>
  amount === undefined ? NOTHING : twoDecimals.format(amount)

// "4 of 5".
export const outOfRows = (done: number, all: number) => `${done} of ${all}`

const oeeLimit = ({ target_oee }: LimitsNow) =>
  target_oee ?? startingLimits.target_oee ?? 0

// "65%".
export const targetOeeText = (limits: LimitsNow) =>
  withUnit(limitOf("target_oee"), oeeLimit(limits))

export const isBelowTargetOee = (oee: number, limits: LimitsNow) =>
  rounded(oee) < oeeLimit(limits)

export const leastStations = ({ min_workstations }: LimitsNow) =>
  min_workstations ?? startingLimits.min_workstations ?? 0

export const leastStationsText = (limits: LimitsNow) =>
  numberText(leastStations(limits))
