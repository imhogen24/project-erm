import { EXPIRED, VALID } from "@/lib/calibration"
import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { counted } from "@/lib/process-map"
import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  SOURCE_LOG,
} from "@/lib/tool-id"

import { leastOf, settledCheck } from "../settled-tables"
import { instruments, instrumentStates } from "./instrument-table"
import {
  parameters,
  parameterStates,
  parametersVerified,
  totalSamples,
  VERIFIED,
} from "./parameter-table"
import { objectives, protocols } from "./plan-tables"
import { readings, readingCounts, readingStates } from "./reading-table"
import { limitations, sources } from "./source-tables"

export const planTraced = settledCheck({
  id: "CHK-01",
  check: "Objectives traced and locked, protocols safety cleared",
  screen: INVESTIGATION_PLAN,
  alsoScreens: [INSTRUMENT_LOG],
  tables: [objectives, protocols],
})

export const sourcesVerified = settledCheck({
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
export const instrumentsCalibrated: GateCheck = {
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

// The sheet lists "Max Unresolved Flags 0" as a setting. It is no limit here, so nobody
// can allow an open flag.
export const readingsProven: GateCheck = {
  id: "CHK-04",
  check: "Readings proven, no flag open",
  screen: FIELD_LOG,
  alsoScreens: [INSTRUMENT_LOG],
  limits: ["min_field_readings"],
  needed: (limits) =>
    `At least ${leastOf(readings, limits)} verified, 0 flags open`,
  run: ({ records, limits }) => {
    const states = readingStates(records[FIELD_LOG], records)
    const { verified, openFlags, estimates } = readingCounts(states)
    const least = leastOf(readings, limits)

    const idsOf = (picked: typeof states) => picked.map(({ id }) => id)

    const problems = [
      namedProblem(
        "Calibration did not hold",
        idsOf(states.filter(({ isOutOfCalibration }) => isOutOfCalibration))
      ),
      namedProblem(
        "Flags to settle",
        idsOf(states.filter(({ isFlagOpen }) => isFlagOpen))
      ),
      namedProblem(
        "Not complete yet",
        idsOf(
          states.filter(({ isFinished, isRefused }) => !isFinished || isRefused)
        )
      ),
      verified < least
        ? { problem: `Only ${verified} of ${least} readings are verified.` }
        : {},
    ]

    return {
      found: `${verified} verified, ${counted(openFlags, "flag")} open, ${counted(estimates, "estimate")}`,
      ...problems.find(({ problem }) => problem !== undefined),
    }
  },
}

export const parametersWithinTargets: GateCheck = {
  id: "CHK-05",
  check: "Every parameter within its targets",
  screen: DATA_REPORT,
  alsoScreens: [FIELD_LOG],
  limits: [],
  needed: () => `At least ${parameters.least} parameters, all Verified`,
  run: ({ records }) => {
    const states = parameterStates(records[DATA_REPORT], records)
    const finished = states.filter(({ isFinished }) => isFinished).length

    const { problem } = namedProblem(
      "Not verified",
      states.flatMap(({ id, gate }) => (gate === VERIFIED ? [] : [id]))
    )

    return {
      found: `${parametersVerified(states)} parameters, ${counted(totalSamples(states), "sample")}`,
      ...(finished < parameters.least
        ? {
            problem: `Only ${finished} of ${parameters.least} parameters are complete.`,
          }
        : problem !== undefined && {
            problem: `${problem} Check the readings and the targets.`,
          }),
    }
  },
}

// The gate RG-2.
export const gate: Gate = {
  checks: [
    planTraced,
    sourcesVerified,
    instrumentsCalibrated,
    readingsProven,
    parametersWithinTargets,
  ],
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
    {
      id: "REL-04",
      deliverable: "P2.4 Field Log & Setup Photo Canvas",
      owner: "TE",
    },
    {
      id: "REL-05",
      deliverable: "P2.5 Technical Investigation Report",
      owner: "PL",
    },
  ],
  signsFor: {
    DE: "Plan, protocols and source audit",
    TE: "Calibration and field log",
    AN: "Dataset and its spread",
  },
}
