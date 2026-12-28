import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import { numberOf } from "@/lib/cell-values"
import { decimalText } from "@/lib/concept-choice"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { rounded, type LimitsNow } from "@/lib/project-limits"
import { textIn } from "@/lib/proto-kit"
import { POC_EVAL, TRIAL_LOG } from "@/lib/tool-id"

import { YES } from "../settled-tables"
import { evaluationsTable, MOST_BENCH_TRL } from "./eval-tables"
import { PASS } from "./pre-trial-tables"
import { trialsTable } from "./trial-tables"
import { pocTrialsOf } from "./trial-values"

// What P7.5 evaluates of each capability, and what is wrong in its Achieved TRL.
// Kept free of gate.ts so gate.ts and eval-summary.ts share it cleanly.

export const MOST_TRL_MESSAGE = `A bench-top rig shows at most TRL ${MOST_BENCH_TRL}.`

export const WHOLE_TRL_MESSAGE = `Enter a whole number from 1 to ${MOST_BENCH_TRL}.`

export const TRL_4_NEEDS_PASS = "TRL 4 needs trials that passed."

export const targetExitTrlOf = (limits: LimitsNow) =>
  limits.target_exit_trl ?? MOST_BENCH_TRL

const withTrialOptions = (trials: JsonObject | undefined): TableField => ({
  ...evaluationsTable,
  columns: evaluationsTable.columns.map((column) =>
    column.type === "select" && Array.isArray(column.optionsFrom)
      ? {
          ...column,
          options: ownRowOptions(
            [{ field: trialsTable.key, column: "id", describedBy: "scenario" }],
            trials ?? {}
          ),
        }
      : column
  ),
})

export type CapabilityEval = {
  id: string
  achievedTrl: number | undefined
  wrong?: string
  isComplete: boolean
  isVerified: boolean
  atTarget: boolean
}

export function evaluationsOf(
  records: GateWork["records"],
  limits: LimitsNow
): CapabilityEval[] {
  const payload = records[POC_EVAL]
  const trialsMap = new Map(pocTrialsOf(records).map((t) => [t.id, t]))
  const target = targetExitTrlOf(limits)
  const finished = finishedRows(withTrialOptions(records[TRIAL_LOG]), payload)

  return tableOf(payload, evaluationsTable.key).map((row, index) => {
    const achieved = numberOf(row.achievedTrl)
    const shownIds = picksOf(textIn(row, "shownBy"))

    let wrong: string | undefined

    if (achieved !== undefined) {
      if (Number.isInteger(achieved) && achieved > MOST_BENCH_TRL) {
        wrong = MOST_TRL_MESSAGE
      } else if (!Number.isInteger(achieved) || achieved < 1) {
        wrong = WHOLE_TRL_MESSAGE
      } else if (
        achieved === MOST_BENCH_TRL &&
        shownIds.some((id) => trialsMap.get(id)?.result !== PASS)
      ) {
        wrong = TRL_4_NEEDS_PASS
      }
    }

    const isComplete = finished[index]! && wrong === undefined

    return {
      id: textIn(row, "id"),
      achievedTrl: wrong === undefined ? achieved : undefined,
      ...(wrong !== undefined && { wrong }),
      isComplete,
      isVerified: isComplete && row.verified === YES,
      atTarget:
        wrong === undefined && achieved !== undefined && achieved >= target,
    }
  })
}

export function averageTrlText(evals: readonly CapabilityEval[]): string {
  const levels = evals.flatMap(({ achievedTrl }) =>
    achievedTrl === undefined ? [] : [achievedTrl]
  )

  if (levels.length === 0) {
    return "-"
  }

  return decimalText(
    rounded(levels.reduce((sum, value) => sum + value, 0) / levels.length),
    1
  )
}

export const atTargetText = (evals: readonly CapabilityEval[]) =>
  `${evals.filter(({ atTarget }) => atTarget).length} of ${evals.length}`

export function evalProblems(
  payload: JsonObject,
  around: Pick<Around, "records" | "limits">
): FieldError[] {
  const records = { ...around.records, [POC_EVAL]: payload }

  return evaluationsOf(records, around.limits).flatMap(({ wrong }, row) =>
    wrong === undefined
      ? []
      : [{ field: evaluationsTable.key, row, column: "achievedTrl", message: wrong }]
  )
}
