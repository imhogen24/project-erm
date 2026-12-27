import { EXPIRED, VALID } from "@/lib/calibration"
import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { INSTRUMENT_LOG, INVESTIGATION_PLAN, SOURCE_LOG } from "@/lib/tool-id"

import { leastOf, settledCheck } from "../settled-tables"
import { instruments, instrumentStates } from "./instrument-table"
import { objectives, protocols } from "./plan-tables"
import { limitations, sources } from "./source-tables"

const planTraced = settledCheck({
  id: "CHK-01",
  check: "Objectives traced and locked, protocols safety cleared",
  screen: INVESTIGATION_PLAN,
  alsoScreens: [INSTRUMENT_LOG],
  tables: [objectives, protocols],
})

const sourcesVerified = settledCheck({
  id: "CHK-02",
  check: "Sources verified, limitations closed",
  screen: SOURCE_LOG,
  tables: [sources, limitations],
})

function expiredProblem(ids: readonly string[]): { problem?: string } {
  const { problem } = namedProblem("Calibration expired", ids)
  const it = ids.length === 1 ? "it" : "them"

  return problem === undefined
    ? {}
    : { problem: `${problem} Recalibrate ${it}, or remove ${it}.` }
}

// No limit says how many may be expired: the sheet's "Max Expired Calibrations" is 0
// for every project.
const instrumentsCalibrated: GateCheck = {
  id: "CHK-03",
  check: "Every instrument calibrated",
  screen: INSTRUMENT_LOG,
  limits: ["min_calibrated_instruments"],
  needed: (limits) =>
    `At least ${leastOf(instruments, limits)} valid, 0 expired`,
  run: ({ records, limits }) => {
    const payload = records[INSTRUMENT_LOG]
    const states = instrumentStates(payload)
    const least = leastOf(instruments, limits)

    const idsOf = (status: string) =>
      states.flatMap((each) => (each.status === status ? [each.id] : []))

    const valid = idsOf(VALID).length
    const expired = idsOf(EXPIRED)

    const problems = [
      payload?.reportDate ? {} : { problem: "Fill in the report date." },
      expiredProblem(expired),
      namedProblem(
        "Not complete yet",
        states.flatMap(({ id, isFinished }) => (isFinished ? [] : [id]))
      ),
      valid < least
        ? { problem: `Only ${valid} of ${least} instruments are valid.` }
        : {},
    ]

    return {
      found: `${valid} valid, ${expired.length} expired`,
      ...problems.find(({ problem }) => problem !== undefined),
    }
  },
}

// The gate RG-2 as far as the first three screens go. P2.4 and P2.5 bring the rest, and
// with them it becomes `gate`.
export const unfinishedGate: Gate = {
  checks: [planTraced, sourcesVerified, instrumentsCalibrated],
  releases: [
    {
      id: "REL-01",
      deliverable: "P2.1 Investigation Plan & Protocols",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P2.2 Legacy Source & Limitation Log",
      owner: "AN",
    },
    {
      id: "REL-03",
      deliverable: "P2.3 ISO 10012 Calibration Certificates",
      owner: "TE",
    },
  ],
  signsFor: {
    DE: "Plan, protocols and source audit",
    TE: "Calibration and field log",
    AN: "Dataset and its spread",
  },
}
