import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import { from0 } from "@/lib/line-capacity"
import { rounded } from "@/lib/project-limits"
import { ranksOf } from "@/lib/ranks"
import {
  amountText,
  NOTHING,
  numberIn,
  outOfRows,
  timedLine,
  type TimedStation,
} from "@/lib/timed-line"
import { CONSTRAINT_REPORT, TAKT_AND_TOC } from "@/lib/tool-id"
import {
  actionsTable,
  BOTTLENECK,
  findingsTable,
  PRIMARY_BOTTLENECK,
  ROUTE_AC_PD,
  STATUS_ROUTE_AC_PD,
  WITHIN_TAKT,
} from "@/workbooks/03B/toc-columns"
import { YES } from "@/workbooks/process-parts"

// Pure functions for P2.3 (takt vs cycle, TOC priority and gain) and P2.4 (finding
// coverage and routing). The screens, checks and linked-project results share them.

const text = z.string().trim().catch("")

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 })

// Numbers shown with at most one decimal and no trailing zero: "25", "533.3", "1,200".
export const summaryAmount = (value: number | undefined) =>
  value === undefined ? NOTHING : oneDecimal.format(value)

// Utilization percentages without trailing .0: "64%", "192%", "100%".
export const utilizationText = (percent: number | undefined) =>
  percent === undefined ? NOTHING : `${oneDecimal.format(percent)}%`

export const stationLabel = (station: Pick<TimedStation, "id" | "name">) =>
  station.name ? `${station.id} ${station.name}` : station.id

export type ConstraintStatus = typeof BOTTLENECK | typeof WITHIN_TAKT

export type StationPriority = {
  id: string
  cycle?: number
  takt?: number
  // In percent, rounded to 6 decimals.
  utilization?: number
  status?: ConstraintStatus
  rank?: number
  word?: "Primary" | "Secondary" | "Low"
  priority?: string
}

// Works out utilization, bottleneck status and TOC priority for each station in order.
// Rank is 1 + how many stations have a strictly longer cycle (after rounding to 6
// decimals). Equal cycles share a rank. Rank 1 is always Primary, even when within takt.
export function stationPrioritiesOf(
  stations: readonly { id: string; cycle?: number }[],
  takt: number | undefined
): StationPriority[] {
  const validTakt = takt !== undefined && takt > 0 ? rounded(takt) : undefined

  const cycles = stations.map(({ cycle }) =>
    cycle !== undefined && cycle > 0 ? rounded(cycle) : undefined
  )

  const ranks = ranksOf(cycles.filter((cycle) => cycle !== undefined))

  return stations.map(({ id }, index): StationPriority => {
    const cycle = cycles[index]

    if (cycle === undefined) {
      return { id, takt: validTakt }
    }

    const rank = ranks.get(cycle)!
    const overTakt = validTakt !== undefined ? cycle > validTakt : undefined

    const utilization =
      validTakt !== undefined ? rounded((cycle / validTakt) * 100) : undefined

    const status: ConstraintStatus | undefined =
      overTakt === undefined ? undefined : overTakt ? BOTTLENECK : WITHIN_TAKT

    const word: StationPriority["word"] =
      rank === 1
        ? "Primary"
        : overTakt === undefined
          ? undefined
          : overTakt
            ? "Secondary"
            : "Low"

    return {
      id,
      cycle,
      takt: validTakt,
      utilization,
      status,
      rank,
      word,
      priority: word === undefined ? undefined : `${rank} - ${word}`,
    }
  })
}

// Sum of valid non-negative gains, or undefined when none are given.
export function potentialGainOf(
  gains: readonly (number | undefined)[]
): number | undefined {
  const valid = gains.flatMap((gain) => from0(gain) ?? [])

  if (valid.length === 0) {
    return undefined
  }

  return rounded(valid.reduce((sum, gain) => sum + gain, 0))
}

// How much throughput gain the line needs to reach its target, at least 0.
export function neededGainOf(
  throughput: number | undefined,
  outputNow: number | undefined
): number | undefined {
  if (throughput === undefined || throughput <= 0 || outputNow === undefined) {
    return undefined
  }

  return Math.max(0, rounded(throughput - outputNow))
}

export const isGainBelowNeeded = (
  gain: number | undefined,
  needed: number | undefined
) =>
  gain !== undefined && needed !== undefined && rounded(gain) < rounded(needed)

// Known station IDs that a select from P2.1 offers (non-empty, non-N/A names).
const knownStationIds = (stations: readonly TimedStation[]) =>
  stations.flatMap(({ id, name }) =>
    id !== "" && name !== "" && name.toUpperCase() !== "N/A" ? [id] : []
  )

// Known finding IDs that a select from P2.3 offers (rows with an ID and phenomenon).
const knownFindingIds = (records: GateWork["records"]) =>
  tableOf(records[TAKT_AND_TOC], "findings").flatMap((row) => {
    const id = text.parse(row.id)
    const phenomenon = text.parse(row.phenomenon)

    return id !== "" && phenomenon !== "" && phenomenon.toUpperCase() !== "N/A"
      ? [id]
      : []
  })

const withOptions = (
  table: TableField,
  columnKey: string,
  options: readonly string[]
): TableField => ({
  ...table,
  columns: table.columns.map((column) =>
    column.key === columnKey && column.type === "select"
      ? { ...column, options: [...options] }
      : column
  ),
})

export type ParsedFinding = {
  id: string
  phenomenon: string
  station: string
  classification: string
  rootCause: string
  gain?: number
  targetPhase: string
  verified: string
  isComplete: boolean
}

export type FindingsSummary = {
  rows: ParsedFinding[]
  all: number
  complete: ParsedFinding[]
  verified: number
  notVerified: string[]
  potentialGain?: number
}

export function tocFindingsOf(records: GateWork["records"]): FindingsSummary {
  const { stations } = timedLine(records)
  const payload = records[TAKT_AND_TOC]
  const raw = tableOf(payload, "findings")
  const known = knownStationIds(stations)

  const finished = finishedRows(
    withOptions(findingsTable, "station", known),
    payload
  )

  const rows = raw.map((row, index): ParsedFinding => {
    const gain = from0(numberIn(row, "gain"))

    return {
      id: text.parse(row.id),
      phenomenon: text.parse(row.phenomenon),
      station: text.parse(row.station),
      classification: text.parse(row.classification),
      rootCause: text.parse(row.rootCause),
      gain,
      targetPhase: text.parse(row.targetPhase),
      verified: text.parse(row.verified),
      isComplete: finished[index] === true && gain !== undefined,
    }
  })

  const complete = rows.filter(({ isComplete }) => isComplete)

  return {
    rows,
    all: rows.length,
    complete,
    verified: complete.filter(({ verified }) => verified === YES).length,
    notVerified: rows
      .filter(({ verified }) => verified !== YES)
      .map(({ id }) => id),
    potentialGain: potentialGainOf(complete.map(({ gain }) => gain)),
  }
}

export type ParsedAction = {
  id: string
  finding: string
  intervention: string
  routing: string
  machine: string
  owner: string
  status: string
  isComplete: boolean
}

export type ActionsSummary = {
  rows: ParsedAction[]
  complete: ParsedAction[]
  custom: ParsedAction[]
  findingIds: string[]
  coveredIds: Set<string>
  uncovered: string[]
}

export function constraintActionsOf(
  records: GateWork["records"]
): ActionsSummary {
  const payload = records[CONSTRAINT_REPORT]
  const raw = tableOf(payload, "actions")
  const knownFindings = knownFindingIds(records)

  const finished = finishedRows(
    withOptions(actionsTable, "finding", knownFindings),
    payload
  )

  const rows = raw.map((row, index): ParsedAction => {
    const routing = text.parse(row.routing)
    const status = text.parse(row.status)

    const wrongRouteStatus =
      status === STATUS_ROUTE_AC_PD && routing !== ROUTE_AC_PD

    return {
      id: text.parse(row.id),
      finding: text.parse(row.finding),
      intervention: text.parse(row.intervention),
      routing,
      machine: text.parse(row.machine),
      owner: text.parse(row.owner),
      status,
      isComplete: finished[index] === true && !wrongRouteStatus,
    }
  })

  const complete = rows.filter(({ isComplete }) => isComplete)
  const custom = complete.filter(({ routing }) => routing === ROUTE_AC_PD)

  const findingIds = tableOf(records[TAKT_AND_TOC], "findings")
    .map((row) => text.parse(row.id))
    .filter((id) => id !== "")

  const coveredIds = new Set(complete.map(({ finding }) => finding))
  const uncovered = findingIds.filter((id) => !coveredIds.has(id))

  return {
    rows,
    complete,
    custom,
    findingIds,
    coveredIds,
    uncovered,
  }
}

export const tocMessages = {
  notVerified: "Check this on the floor, then pick Yes.",
  negativeGain: "Enter 0 or more.",
  wrongRouteStatus:
    "Set Routing Target to the custom machine, or pick another status.",
} as const

export const notPrimaryMessage = (
  primaryIds: readonly string[],
  station: string
) => {
  const verb = primaryIds.length === 1 ? "has" : "have"

  const names =
    primaryIds.length <= 1
      ? (primaryIds[0] ?? "")
      : `${primaryIds.slice(0, -1).join(", ")} and ${primaryIds.at(-1)}`

  return `${names} ${verb} the longest effective cycle, so ${station} is not the primary bottleneck.`
}

const withScreen = (
  { records }: GateWork,
  toolId: string,
  values: JsonObject
): GateWork["records"] => ({ ...records, [toolId]: values })

const sixDecimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 })

// Whether a cycle and the takt time look the same with two decimals and are not.
const looksLikeTakt = (cycle: number | undefined, takt: number | undefined) =>
  cycle !== undefined &&
  takt !== undefined &&
  amountText(cycle) === amountText(takt) &&
  rounded(cycle) !== rounded(takt)

const longText = (value: number | undefined) =>
  value === undefined ? NOTHING : sixDecimals.format(value)

// What P2.3 shows as it is typed.
export function taktTotals(values: JsonObject, around: GateWork): JsonObject {
  const records = withScreen(around, TAKT_AND_TOC, values)
  const { takt, stations, figures } = timedLine(records)
  const priorities = stationPrioritiesOf(stations, takt.takt)
  const byId = new Map(stations.map((station) => [station.id, station]))
  const priorityById = new Map(priorities.map((each) => [each.id, each]))
  const findings = tocFindingsOf(records)

  const primaryStations = figures.longestCycle
    ? figures.longestCycle.ids
        .flatMap((id) => {
          const station = byId.get(id)

          return station ? [stationLabel(station)] : []
        })
        .join(", ")
    : NOTHING

  // Two that look the same with two decimals have all six the status goes by, so the
  // chart, which draws what the cells say, has a cycle just over the takt time over it
  // too. The takt time is written alike in every row, as it is the chart's one limit.
  const taktText = stations.some(({ cycle }) => looksLikeTakt(cycle, takt.takt))
    ? longText(takt.takt)
    : amountText(takt.takt)

  return {
    takt: tableOf(values, "takt").map(({ id }): JsonObject => {
      const stationId = text.parse(id)
      const station = byId.get(stationId)
      const priority = priorityById.get(stationId)

      return station
        ? {
            station: station.name,
            cycle: looksLikeTakt(station.cycle, takt.takt)
              ? longText(station.cycle)
              : amountText(station.cycle),
            takt: taktText,
            utilization: utilizationText(priority?.utilization),
            status: priority?.status ?? NOTHING,
            priority: priority?.priority ?? NOTHING,
          }
        : {}
    }),
    primaryBottleneck: primaryStations,
    findingsVerified: outOfRows(findings.verified, findings.all),
    potentialGain:
      findings.potentialGain === undefined
        ? NOTHING
        : `${summaryAmount(findings.potentialGain)} kg/hr`,
  }
}

// What is wrong beyond P2.3's own field rules.
export function taktProblems(
  values: JsonObject,
  around: GateWork
): FieldError[] {
  const records = withScreen(around, TAKT_AND_TOC, values)
  const { stations, figures } = timedLine(records)
  const known = new Set(knownStationIds(stations))
  const primaryIds = figures.longestCycle?.ids ?? []

  return tableOf(values, "findings").flatMap((row, index): FieldError[] => {
    const errors: FieldError[] = []
    const station = text.parse(row.station)
    const classification = text.parse(row.classification)
    const gain = numberIn(row, "gain")

    if (
      classification === PRIMARY_BOTTLENECK &&
      station !== "" &&
      known.has(station) &&
      primaryIds.length > 0 &&
      !primaryIds.includes(station)
    ) {
      errors.push({
        field: "findings",
        row: index,
        column: "classification",
        message: notPrimaryMessage(primaryIds, station),
      })
    }

    if (gain !== undefined && gain < 0) {
      errors.push({
        field: "findings",
        row: index,
        column: "gain",
        message: tocMessages.negativeGain,
      })
    }

    if (row.verified === "No") {
      errors.push({
        field: "findings",
        row: index,
        column: "verified",
        message: tocMessages.notVerified,
      })
    }

    return errors
  })
}

// What is wrong beyond P2.4's own field rules.
export function constraintProblems(values: JsonObject): FieldError[] {
  return tableOf(values, "actions").flatMap((row, index): FieldError[] => {
    const routing = text.parse(row.routing)
    const status = text.parse(row.status)

    if (
      status === STATUS_ROUTE_AC_PD &&
      routing !== "" &&
      routing !== ROUTE_AC_PD
    ) {
      return [
        {
          field: "actions",
          row: index,
          column: "status",
          message: tocMessages.wrongRouteStatus,
        },
      ]
    }

    return []
  })
}
