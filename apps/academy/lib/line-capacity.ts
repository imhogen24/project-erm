import { rounded } from "@/lib/project-limits"

// What a line can make, as pure functions of numbers: its takt, the timed trials, the
// effective cycle and the OEE of each station. The screens and the checks of 03B use
// them (lib/capacity-screens.ts, workbooks/03B/gate.ts). A result whose input is
// missing or not allowed is undefined. Nothing is rounded before the end.

type Maybe = number | undefined

// Minutes in a day.
export const LONGEST_SHIFT = 1440

export const TRIALS = 5

// In percent.
const HIGHEST_SPREAD = 15

const roundedOf = (value: Maybe) =>
  value === undefined ? undefined : rounded(value)

const above0 = (value: Maybe) =>
  value !== undefined && value > 0 ? value : undefined

export const from0 = (value: Maybe) =>
  value !== undefined && value >= 0 ? value : undefined

export const shiftAllowed = (shift: Maybe) =>
  shift !== undefined && shift <= LONGEST_SHIFT ? above0(shift) : undefined

export type ShiftBasis = {
  shift?: number
  breaks?: number
  // In kg/hr and kg.
  throughput?: number
  batch?: number
}

export type Takt = {
  // Minutes.
  netTime?: number
  shiftHours?: number
  shiftOutput?: number
  batches?: number
  takt?: number
  taktRate?: number
}

export function taktOf(basis: ShiftBasis): Takt {
  const shift = shiftAllowed(basis.shift)
  const breaks = from0(basis.breaks)
  const throughput = above0(basis.throughput)
  const batch = above0(basis.batch)

  if (shift === undefined || breaks === undefined || breaks >= shift) {
    return {}
  }

  const netTime = shift - breaks
  const shiftHours = netTime / 60
  const time = { netTime: rounded(netTime), shiftHours: rounded(shiftHours) }

  if (throughput === undefined) {
    return time
  }

  const shiftOutput = throughput * shiftHours
  const output = { ...time, shiftOutput: rounded(shiftOutput) }

  if (batch === undefined) {
    return output
  }

  const batches = shiftOutput / batch
  const takt = netTime / batches

  return {
    ...output,
    batches: rounded(batches),
    takt: rounded(takt),
    taktRate: rounded(60 / takt),
  }
}

export const NORMAL = "Normal"

export const HIGH_VARIANCE = "High variance"

export type Study = {
  mean?: number
  // In percent.
  spread?: number
  flag?: typeof NORMAL | typeof HIGH_VARIANCE
}

export function studyOf(trials: readonly Maybe[]): Study {
  const timed = trials.flatMap((trial) => above0(trial) ?? [])

  if (timed.length !== TRIALS) {
    return {}
  }

  const mean = timed.reduce((sum, trial) => sum + trial, 0) / TRIALS

  const spread = rounded(
    ((Math.max(...timed) - Math.min(...timed)) / mean) * 100
  )

  return {
    mean: rounded(mean),
    spread,
    flag: spread > HIGHEST_SPREAD ? HIGH_VARIANCE : NORMAL,
  }
}

export const LINE_OK = "OK"

export const OVER_TAKT = "Over takt"

export const DOWNTIME_MISSING = "Downtime missing"

export type LineCheck =
  typeof LINE_OK | typeof OVER_TAKT | typeof DOWNTIME_MISSING

export type StationCycle = {
  // Minutes for one batch.
  run?: number
  setup?: number
  downtime?: number
  isIncluded: boolean
}

export type CycleFigures = {
  cycle?: number
  // Left out while the setup or the downtime is not known.
  hasDowntime?: boolean
  check?: LineCheck
}

export function cycleOf(station: StationCycle, takt: Maybe): CycleFigures {
  const run = above0(station.run)
  const setup = from0(station.setup)
  const downtime = from0(station.downtime)

  if (setup === undefined || downtime === undefined) {
    return {}
  }

  const hasDowntime = station.isIncluded && setup + downtime > 0

  if (run === undefined) {
    return { hasDowntime }
  }

  const cycle = rounded(run + setup + downtime)

  const againstTakt = () => {
    if (takt === undefined) {
      return undefined
    }

    return cycle > rounded(takt) ? OVER_TAKT : LINE_OK
  }

  return {
    cycle,
    hasDowntime,
    check: hasDowntime ? againstTakt() : DOWNTIME_MISSING,
  }
}

export type StationRun = {
  // Minutes of the shift.
  netTime?: number
  loss?: number
  // Minutes for one batch.
  ideal?: number
  batchesRun?: number
  goodBatches?: number
}

// In percent.
export type Oee = {
  availability?: number
  performance?: number
  quality?: number
  oee?: number
}

export const batchesAllowed = (batches: Maybe) =>
  batches !== undefined && Number.isInteger(batches)
    ? above0(batches)
    : undefined

export const goodAllowed = (good: Maybe, batchesRun: Maybe) =>
  good !== undefined &&
  Number.isInteger(good) &&
  good <= (batchesAllowed(batchesRun) ?? Infinity)
    ? from0(good)
    : undefined

export const lossAllowed = (loss: Maybe, netTime: Maybe) =>
  loss !== undefined && loss < (netTime ?? Infinity) ? from0(loss) : undefined

export function oeeOf(station: StationRun): Oee {
  const netTime = above0(station.netTime)
  const loss = lossAllowed(station.loss, netTime)
  const ideal = above0(station.ideal)
  const batches = batchesAllowed(station.batchesRun)
  const good = goodAllowed(station.goodBatches, batches)

  const running =
    netTime === undefined || loss === undefined ? undefined : netTime - loss

  const availability =
    netTime === undefined || running === undefined
      ? undefined
      : running / netTime

  const performance =
    running === undefined || ideal === undefined || batches === undefined
      ? undefined
      : (ideal * batches) / running

  const quality =
    batches === undefined || good === undefined ? undefined : good / batches

  const oee =
    availability === undefined ||
    performance === undefined ||
    quality === undefined
      ? undefined
      : availability * performance * quality

  const percent = (share: Maybe) => roundedOf(share && share * 100)

  return {
    availability: percent(availability),
    performance: percent(performance),
    quality: percent(quality),
    oee: percent(oee),
  }
}

export type LineStation = {
  id: string
  cycle?: number
  batchesRun?: number
  oee?: number
}

// The stations that share a value, such as the longest cycle, in their order.
export type AtStations = { value: number; ids: string[] }

export type LineFigures = {
  longestCycle?: AtStations
  fewestBatches?: number
  // In kg/hr: what the line made, and what its slowest station could make.
  outputNow?: number
  capacity?: number
  // In percent.
  lowestOee?: AtStations
  averageOee?: number
}

// One value of every station, or undefined until each has it.
function ofAll<Station>(
  stations: readonly Station[],
  valueOf: (station: Station) => Maybe
): number[] | undefined {
  const values = stations.flatMap((station) => valueOf(station) ?? [])

  return stations.length > 0 && values.length === stations.length
    ? values
    : undefined
}

export function sumOfAll<Station>(
  stations: readonly Station[],
  valueOf: (station: Station) => Maybe
): Maybe {
  return roundedOf(
    ofAll(stations, valueOf)?.reduce((sum, value) => sum + value, 0)
  )
}

function atStations(
  stations: readonly LineStation[],
  valueOf: (station: LineStation) => Maybe,
  pick: (...values: number[]) => number
): AtStations | undefined {
  const values = ofAll(stations, valueOf)

  if (!values) {
    return undefined
  }

  const value = pick(...values)

  return {
    value,
    ids: stations.flatMap((station) =>
      valueOf(station) === value ? [station.id] : []
    ),
  }
}

// The whole line. Each figure is left out until every station has what it needs.
export function lineOf(
  stations: readonly LineStation[],
  { batch, shiftHours }: { batch?: number; shiftHours?: number }
): LineFigures {
  const size = above0(batch)
  const hours = above0(shiftHours)

  const longestCycle = atStations(stations, ({ cycle }) => cycle, Math.max)

  const fewestBatches = atStations(
    stations,
    ({ batchesRun }) => batchesAllowed(batchesRun),
    Math.min
  )?.value

  const sumOfOee = sumOfAll(stations, ({ oee }) => oee)

  return {
    longestCycle,
    fewestBatches,
    outputNow: roundedOf(
      fewestBatches && size && hours && (fewestBatches * size) / hours
    ),
    capacity: roundedOf(
      size && longestCycle && (size * 60) / longestCycle.value
    ),
    lowestOee: atStations(stations, ({ oee }) => oee, Math.min),
    averageOee:
      sumOfOee === undefined ? undefined : rounded(sumOfOee / stations.length),
  }
}
