import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { tableOf, type GateCheck, type GateWork } from "@/lib/gate"
import { percentText } from "@/lib/process-steps"
import {
  NOTHING,
  numberIn,
  outOfRows,
  targetOeeText,
  timedLine,
} from "@/lib/timed-line"
import {
  constraintActionsOf,
  isGainBelowNeeded,
  neededGainOf,
  stationLabel,
  summaryAmount,
  tocFindingsOf,
} from "@/lib/toc-analysis"
import { CAPACITY_BASIS, CONSTRAINT_REPORT } from "@/lib/tool-id"
import { FAILED, PASSED } from "@/workbooks/process-parts"
import {
  bottleneckIsolated,
  downtimeIncluded,
  limitationsLogged,
  oeeWorkedOut,
} from "@/workbooks/03B/gate"
import { BELOW_NEEDED_GAIN } from "@/workbooks/03B/toc-columns"

// What P2.4 shows as it is typed: the five read-only executive summary rows from P2.1
// to P2.3, the station and gain of each action row, and the totals under the actions.

const text = z.string().trim().catch("")

const statusOf = (check: GateCheck, work: GateWork) =>
  check.run(work).problem === undefined ? PASSED : FAILED

function summaryOf(work: GateWork): JsonObject[] {
  const { records, limits } = work
  const basis = records[CAPACITY_BASIS]
  const batch = numberIn(basis, "batch")
  const throughput = numberIn(basis, "throughput")
  const { takt, stations, figures } = timedLine(records)
  const findings = tocFindingsOf(records)
  const byId = new Map(stations.map((station) => [station.id, station]))

  const stationNames = (ids: readonly string[]) =>
    ids
      .flatMap((id) => {
        const station = byId.get(id)

        return station ? [stationLabel(station)] : []
      })
      .join(", ")

  const neededGain = neededGainOf(throughput, figures.outputNow)
  const validBatch = batch !== undefined && batch > 0 ? batch : undefined

  const validThroughput =
    throughput !== undefined && throughput > 0 ? throughput : undefined

  const chk01 = statusOf(downtimeIncluded, work)
  const chk02 = statusOf(oeeWorkedOut, work)
  const chk03 = statusOf(limitationsLogged, work)
  const chk04 = statusOf(bottleneckIsolated, work)

  const gainFinding = () => {
    if (
      findings.complete.length === 0 ||
      findings.potentialGain === undefined
    ) {
      return NOTHING
    }

    const base = `Gain expected from ${findings.complete.length} ${
      findings.complete.length === 1 ? "finding" : "findings"
    }`

    return isGainBelowNeeded(findings.potentialGain, neededGain)
      ? `${base}. ${BELOW_NEEDED_GAIN}`
      : base
  }

  return [
    {
      finding:
        validBatch !== undefined && validThroughput !== undefined
          ? `Longest cycle allowed for a ${summaryAmount(validBatch)} kg batch at ${summaryAmount(validThroughput)} kg/hr`
          : NOTHING,
      value:
        takt.takt === undefined ? NOTHING : `${summaryAmount(takt.takt)} min`,
      target: NOTHING,
      status: chk01,
    },
    {
      finding: figures.longestCycle
        ? `Longest effective cycle, ${stationNames(figures.longestCycle.ids)}, with setup and downtime`
        : NOTHING,
      value:
        figures.longestCycle === undefined
          ? NOTHING
          : `${summaryAmount(figures.longestCycle.value)} min`,
      target:
        takt.takt === undefined ? NOTHING : `${summaryAmount(takt.takt)} min`,
      status: chk01,
    },
    {
      finding: "Line output now",
      value:
        figures.outputNow === undefined
          ? NOTHING
          : `${summaryAmount(figures.outputNow)} kg/hr`,
      target:
        validThroughput === undefined
          ? NOTHING
          : `${summaryAmount(validThroughput)} kg/hr`,
      status: chk02,
    },
    {
      finding: figures.lowestOee
        ? `Lowest OEE of ${stations.length} ${stations.length === 1 ? "station" : "stations"}, ${stationNames(figures.lowestOee.ids)}`
        : NOTHING,
      value: percentText(figures.lowestOee?.value),
      target: targetOeeText(limits),
      status: chk02 === PASSED && chk03 === PASSED ? PASSED : FAILED,
    },
    {
      finding: gainFinding(),
      value:
        findings.potentialGain === undefined
          ? NOTHING
          : `${summaryAmount(findings.potentialGain)} kg/hr`,
      target:
        neededGain === undefined
          ? NOTHING
          : `${summaryAmount(neededGain)} kg/hr`,
      status: chk04,
    },
  ]
}

export function constraintTotals(
  values: JsonObject,
  around: GateWork
): JsonObject {
  const work: GateWork = {
    ...around,
    records: { ...around.records, [CONSTRAINT_REPORT]: values },
  }

  const { stations } = timedLine(work.records)
  const stationById = new Map(stations.map((station) => [station.id, station]))
  const findings = tocFindingsOf(work.records)

  const findingById = new Map(
    findings.rows.flatMap((row) => (row.id !== "" ? [[row.id, row] as const] : []))
  )

  const actions = constraintActionsOf(work.records)

  const covered = actions.findingIds.filter((id) =>
    actions.coveredIds.has(id)
  ).length

  return {
    summary: summaryOf(work),
    actions: tableOf(values, "actions").map((row) => {
      const finding = findingById.get(text.parse(row.finding))
      const station = finding ? stationById.get(finding.station) : undefined

      return {
        station: station ? stationLabel(station) : NOTHING,
        gain:
          finding?.gain === undefined ? NOTHING : summaryAmount(finding.gain),
      }
    }),
    findingsCovered: outOfRows(covered, actions.findingIds.length),
    customMachines: String(actions.custom.length),
  }
}
