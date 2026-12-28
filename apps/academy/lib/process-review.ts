import type { JsonObject } from "@imhogen/engine/db/schema"

import type { GateCheck, GateWork } from "@/lib/gate"
import { correctionCounts } from "@/lib/process-corrections"
import { counted, gembaCounts, outOf, scopeTallies } from "@/lib/process-map"
import {
  figuresOf,
  leastStepsText,
  percentText,
  stepsOf,
  targetText,
} from "@/lib/process-steps"
import {
  GEMBA_AND_ISSUES,
  PROCESS_SEQUENCE,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"
import {
  boundaryRows,
  LEAST_ISSUES,
  LEAST_OBSERVATIONS,
  LEAST_STAGES,
} from "@/workbooks/03A/columns"
import {
  boundaryLocked,
  correctionsClosed,
  floorLogged,
  stepsMapped,
} from "@/workbooks/03A/gate"
import { FAILED, PASSED } from "@/workbooks/process-parts"

const statusOf = (check: GateCheck, work: GateWork) =>
  check.run(work).problem === undefined ? PASSED : FAILED

// The baseline: the phase in four lines, in the order of its fixed rows. Each status is
// the result of that screen's check on the phase page.
function baselineOf(work: GateWork): JsonObject[] {
  const { records, limits } = work
  const { boundaries, stages } = scopeTallies(records[SCOPE_AND_SIPOC])
  const gemba = gembaCounts(records[GEMBA_AND_ISSUES])
  const { steps, va, nva, pce } = figuresOf(stepsOf(records[PROCESS_SEQUENCE]))
  const corrections = correctionCounts(records[STAKEHOLDER_REVIEW], records)

  return [
    {
      outcome: `Boundaries: ${outOf(boundaries)}. SIPOC: ${outOf(stages)}`,
      target: `${boundaryRows.length} boundaries, at least ${LEAST_STAGES} stages`,
      status: statusOf(boundaryLocked, work),
    },
    {
      outcome: [
        counted(gemba.observations, "observation"),
        counted(gemba.deviations, "SOP deviation"),
        counted(gemba.highSeverity, "high-severity issue"),
      ].join(", "),
      target: `At least ${LEAST_OBSERVATIONS} observations and ${LEAST_ISSUES} issues`,
      status: statusOf(floorLogged, work),
    },
    {
      outcome: `${counted(steps, "step")} (VA ${va}, NVA ${nva}), PCE ${percentText(pce)}`,
      target: `At least ${leastStepsText(limits)} steps, target PCE ${targetText(limits)}`,
      status: statusOf(stepsMapped, work),
    },
    {
      outcome: `${corrections.closed} of ${corrections.all} closed`,
      target: "0 open",
      status: statusOf(correctionsClosed, work),
    },
  ]
}

// What P1.4 shows under its corrections: `around` holds the other screens as they are
// saved, and the corrections are as they are typed.
export function reviewTotals(
  payload: JsonObject,
  around: GateWork
): JsonObject {
  const { all, closed, open } = correctionCounts(payload, around.records)

  return {
    correctionCount: String(all),
    closedCount: String(closed),
    openCount: String(open.length),
    baseline: baselineOf({
      ...around,
      records: { ...around.records, [STAKEHOLDER_REVIEW]: payload },
    }),
  }
}
