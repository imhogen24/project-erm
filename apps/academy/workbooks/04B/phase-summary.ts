import type { JsonObject } from "@imhogen/engine/db/schema"

import { EXPIRED, VALID } from "@/lib/calibration"
import type { GateWork } from "@/lib/gate"
import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  SOURCE_LOG,
} from "@/lib/tool-id"

import { leastOf, settledCount } from "../settled-tables"
import { statusOf } from "../summary-table"
import {
  instrumentsCalibrated,
  parametersWithinTargets,
  planTraced,
  readingsProven,
  sourcesVerified,
} from "./gate"
import { instruments, instrumentStates } from "./instrument-table"
import {
  parameters,
  parameterStates,
  parametersVerified,
} from "./parameter-table"
import { objectives, protocols } from "./plan-tables"
import { readings, readingCounts, readingStates } from "./reading-table"
import { limitations, sources } from "./source-tables"

// The phase in four lines, in the order of summaryRows. Each status is the result of that
// screen's check on the phase page. `around` holds the other screens as they are saved,
// and the parameters are as they are typed.
export function summaryValues(
  payload: JsonObject,
  around: GateWork
): JsonObject {
  const records: GateWork["records"] = {
    ...around.records,
    [DATA_REPORT]: payload,
  }

  const { limits } = around

  const work = { ...around, records }
  const plan = records[INVESTIGATION_PLAN]
  const audit = records[SOURCE_LOG]
  const states = instrumentStates(records[INSTRUMENT_LOG])

  const countOf = (status: string) =>
    states.filter((each) => each.status === status).length

  const { verified } = readingCounts(readingStates(records[FIELD_LOG], records))

  return {
    summary: [
      {
        outcome: `Objectives: ${settledCount(objectives, plan, records)}. Protocols cleared: ${settledCount(protocols, plan, records)}`,
        target: `At least ${leastOf(objectives, limits)} objectives and ${leastOf(protocols, limits)} protocols`,
        status: statusOf(work, planTraced),
      },
      {
        outcome: `Sources verified: ${settledCount(sources, audit)}. Limitations closed: ${settledCount(limitations, audit)}`,
        target: `At least ${leastOf(sources, limits)} sources and ${leastOf(limitations, limits)} limitations`,
        status: statusOf(work, sourcesVerified),
      },
      {
        outcome: `Valid: ${countOf(VALID)}. Expired: ${countOf(EXPIRED)}`,
        target: `At least ${leastOf(instruments, limits)} valid, 0 expired`,
        status: statusOf(work, instrumentsCalibrated),
      },
      {
        outcome: `Verified readings: ${verified}. Parameters verified: ${parametersVerified(parameterStates(payload, records))}`,
        target: `At least ${leastOf(readings, limits)} readings and ${leastOf(parameters, limits)} parameters`,
        status: statusOf(work, readingsProven, parametersWithinTargets),
      },
    ],
  }
}
