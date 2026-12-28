import type { JsonObject } from "@imhogen/engine/db/schema"

import type { GateCheck, GateWork } from "@/lib/gate"
import { tableOf } from "@/lib/gate"
import {
  hazardsOf,
  HIGH_RISK_FROM,
  safetyLayersOf,
  uncoveredHazardsOf,
} from "@/lib/hazop"
import {
  channelRowsOf,
  channelTotals,
  instrumentsOf,
} from "@/lib/instruments"
import type { Around } from "@/lib/live-values"
import { percentText } from "@/lib/process-steps"
import { isRowStarted } from "@/lib/started-rows"
import {
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"
import { interlocksVerified, limitsDefined } from "@/workbooks/03E/gate"
import { hazopClosed, safetyLayersVerified } from "@/workbooks/03E/hazop-checks"
import {
  CLOSED,
  layersTable,
  NOT_YET,
  PASSED,
  PHASE_SUMMARY,
  SIS_LAYERS,
} from "@/workbooks/03E/hazop-tables"
import {
  enoughChannels,
  indexComplete,
  sheetsDrawn,
  tagsMatch,
} from "@/workbooks/03E/instrument-checks"
import { NOTHING } from "@/workbooks/03E/instrument-tables"
import { interlocks, variables } from "@/workbooks/03E/tables"
import { settledCount } from "@/workbooks/settled-tables"

// What P5.4 works out as it is typed: its own totals, the hazards still missing a
// verified layer, and the live phase summary from P5.1 to P5.4.

const NONE = "None"

const allPass = (checks: readonly GateCheck[], work: GateWork) =>
  checks.every((check) => check.run(work).problem === undefined)
    ? PASSED
    : NOT_YET

export function safetyClosureValues(
  payload: JsonObject,
  { records, limits }: Pick<Around, "records" | "limits">
): JsonObject {
  const work: GateWork = {
    records: { ...records, [SAFETY_CLOSURE]: payload },
    limits,
  }

  const p51 = work.records[CONTROL_LIMITS]
  const p52 = work.records[INSTRUMENT_PID]
  const p53 = work.records[HAZOP_MATRIX]

  const rows = tableOf(payload, SIS_LAYERS)
  const layers = safetyLayersOf(payload, work.records)

  const started = layers.filter((_, index) =>
    isRowStarted(layersTable, rows[index]!, index)
  )

  const pidSyncedCount = `${started.filter(({ isComplete, isPidSynced }) => isComplete && isPidSynced).length} of ${started.length}`

  const verifiedCount = `${started.filter(({ isVerified }) => isVerified).length} of ${started.length}`

  const hazards = hazardsOf(p53)
  const uncovered = uncoveredHazardsOf(hazards, layers)

  const tagCount = instrumentsOf(p52, p51).filter(
    ({ tag }) => tag !== undefined
  ).length

  const channels = channelRowsOf(p52, limits)
  const allChannels = channelTotals(channels)

  const hasSpare =
    allChannels.active > 0 &&
    channels.some(({ chosen }) => chosen !== undefined)

  const highLeft = hazards.filter(
    ({ resRisk }) => resRisk !== undefined && resRisk >= HIGH_RISK_FROM
  ).length

  const notClosed = hazards.filter(({ status }) => status !== CLOSED).length

  return {
    pidSyncedCount,
    verifiedCount,
    uncoveredHazards: uncovered.join(", ") || NONE,
    [PHASE_SUMMARY]: [
      {
        outcome: `Limits: ${settledCount(variables, p51)}, interlocks: ${settledCount(interlocks, p51)}`,
        status: allPass([limitsDefined, interlocksVerified], work),
      },
      {
        outcome: `${tagCount} ${tagCount === 1 ? "tag" : "tags"}, ${tagsMatch.run(work).found}, ${hasSpare ? percentText(allChannels.ratio) : NOTHING} spare channels`,
        status: allPass(
          [indexComplete, sheetsDrawn, tagsMatch, enoughChannels],
          work
        ),
      },
      {
        outcome: `High or critical left: ${highLeft}, not closed: ${notClosed}`,
        status: allPass([hazopClosed], work),
      },
      {
        outcome: `On the P&ID: ${pidSyncedCount}, verified: ${verifiedCount}`,
        status: allPass([safetyLayersVerified], work),
      },
    ],
  }
}
