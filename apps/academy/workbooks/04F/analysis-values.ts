import type { JsonObject } from "@imhogen/engine/db/schema"

import type { GateWork } from "@/lib/gate"
import {
  ANALYSIS_AND_NCR,
  DOE_PLAN,
  PRE_TEST,
  RAW_TEST_DATA,
} from "@/lib/tool-id"

import { leastOf } from "../settled-tables"
import { statusOf } from "../summary-table"
import { deviationsClosed, hypothesesJudged } from "./analysis-checks"
import { runs } from "./doe-tables"
import { planTotals } from "./doe-values"
import { closedText, ncrStates } from "./ncr-table"
import { planApproved, planComplete } from "./plan-checks"
import { checks } from "./pre-test-tables"
import {
  highestText,
  uncertaintiesOf,
  uncertaintyLimitText,
} from "./pre-test-values"
import { loggedRuns, validText } from "./raw-data-values"
import { dataComplete, measuredExactly, testingCleared } from "./test-checks"
import { checkStates, clearedText } from "./testing-clearance"
import {
  LEAST_RUNS,
  mainEffects,
  NO_VERDICT,
  numberShown,
  outcomeOf,
  supportedText,
  verdictsOf,
  type Judged,
} from "./verdicts"

// What the app works out on P6.4, as it is typed and in the checks. None of it is stored.

const NOTHING = "-"

const labelOf = ({ id, name }: { id: string; name: string }) =>
  `${id} ${name}`.trim()

// Why hypotheses have no verdict, one sentence for each reason.
function whyNoVerdict(all: readonly Judged[]): string {
  if (all.length === 0) {
    return "P6.1 has no hypotheses yet."
  }

  const without = all.filter(({ verdict }) => verdict === NO_VERDICT)

  const said = (rows: readonly Judged[], one: string, many: string) =>
    rows.length === 0
      ? []
      : [
          `${rows.map(({ id }) => id).join(", ")} ${rows.length === 1 ? one : many}`,
        ]

  return [
    ...said(
      without.filter(({ isComplete }) => !isComplete),
      "is not complete on P6.1.",
      "are not complete on P6.1."
    ),
    ...said(
      without.filter(({ isComplete }) => isComplete),
      `needs at least ${LEAST_RUNS} valid runs.`,
      `need at least ${LEAST_RUNS} valid runs each.`
    ),
  ].join(" ")
}

function summaryOf(
  payload: JsonObject,
  work: GateWork,
  judged: readonly Judged[],
  closed: string
) {
  const { records, limits } = work
  const { runs: planned } = planTotals(records[DOE_PLAN])
  const outcome = outcomeOf(judged)

  return [
    {
      outcome: `${planned} runs planned, ${clearedText(checkStates(records[PRE_TEST]))} checks cleared`,
      target: `At least ${leastOf(runs, limits)} runs and ${checks.least} checks, the plan approved`,
      status: statusOf(work, planComplete, planApproved, testingCleared),
    },
    {
      outcome: `Highest ${highestText(uncertaintiesOf(records[PRE_TEST]))}`,
      target: `At most ${uncertaintyLimitText(limits)}`,
      status: statusOf(work, measuredExactly),
    },
    {
      outcome: `${validText(loggedRuns(records[RAW_TEST_DATA], work))} valid`,
      target: dataComplete.needed(limits),
      status: statusOf(work, dataComplete),
    },
    {
      outcome: [`${supportedText(judged)} supported`, outcome]
        .filter(Boolean)
        .join(", "),
      target: hypothesesJudged.needed(limits),
      status: statusOf(work, hypothesesJudged),
    },
    {
      outcome: / of /.test(closed) ? `${closed} closed` : closed,
      target: "Every one closed",
      status: statusOf(work, deviationsClosed),
    },
  ]
}

// `around` holds the other screens as they are saved, and the log is as it is typed.
export function analysisValues(
  payload: JsonObject,
  around: GateWork
): JsonObject {
  const records = { ...around.records, [ANALYSIS_AND_NCR]: payload }
  const judged = verdictsOf(records)
  const closed = closedText(payload, ncrStates(payload, records))

  return {
    verdicts: judged.map((each) => ({
      hypothesis: each.id,
      response: each.response?.name || NOTHING,
      runs: each.runs,
      target: each.target,
      used: `${each.used} of ${each.planned}`,
      mean: numberShown(each.mean),
      lowest: numberShown(each.lowest),
      highest: numberShown(each.highest),
      found: each.foundText,
      ifRefuted: each.ifRefuted,
      verdict: each.verdict,
    })),
    noVerdict: whyNoVerdict(judged),
    supported: supportedText(judged),
    outcome: outcomeOf(judged) ?? NOTHING,
    effects: mainEffects(records).map((each) => ({
      factor: labelOf(each.factor),
      response: labelOf(each.response),
      low: numberShown(each.low),
      center: numberShown(each.center),
      high: numberShown(each.high),
      effect: numberShown(each.effect),
    })),
    ncrsClosed: closed,
    summary: summaryOf(payload, { ...around, records }, judged, closed),
  }
}
