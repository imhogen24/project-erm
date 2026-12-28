import { allProblems, type GateCheck } from "@/lib/gate"
import {
  hazardsOf,
  HIGH_RISK_FROM,
  safetyLayersOf,
  uncoveredHazardsOf,
} from "@/lib/hazop"
import { namedProblem } from "@/lib/named-problem"
import {
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"

import {
  CLOSED,
  LEAST_HAZARDS,
  LEAST_SIS_LAYERS,
} from "./hazop-tables"
import { tooFew } from "./instrument-checks"

// The checks of the gate PG-5 about P5.3 and P5.4.

export const hazopClosed: GateCheck = {
  id: "CHK-07",
  check: "No high or critical risk left",
  screen: HAZOP_MATRIX,
  limits: [],
  needed: () =>
    `At least ${LEAST_HAZARDS} hazards, each complete, with a residual risk of 9 or less and Closed`,
  run: ({ records }) => {
    const rows = hazardsOf(records[HAZOP_MATRIX])

    const highOrCritical = rows.filter(
      ({ resRisk }) => resRisk !== undefined && resRisk >= HIGH_RISK_FROM
    )

    const closedCount = rows.filter(({ isClosed }) => isClosed).length

    return {
      found: `${highOrCritical.length} left, ${closedCount} of ${rows.length} closed`,
      ...allProblems(
        tooFew(rows.length, LEAST_HAZARDS, "hazards"),
        namedProblem(
          "Not complete",
          rows.flatMap(({ id, isComplete }) => (isComplete ? [] : [id]))
        ),
        namedProblem(
          "Still High or Critical",
          highOrCritical.map(({ id, resRisk }) => `${id} (${resRisk})`)
        ),
        // One that is not complete is named as that alone.
        namedProblem(
          "Not closed",
          rows.flatMap(({ id, isComplete, status }) =>
            isComplete && status !== CLOSED ? [id] : []
          )
        )
      ),
    }
  },
}

export const safetyLayersVerified: GateCheck = {
  id: "CHK-08",
  check: "Safety layers verified and on the P&ID",
  screen: SAFETY_CLOSURE,
  alsoScreens: [CONTROL_LIMITS, INSTRUMENT_PID, HAZOP_MATRIX],
  limits: [],
  needed: () =>
    `At least ${LEAST_SIS_LAYERS} rows, each complete, on the P&ID and Verified, and every hazard of ${HIGH_RISK_FROM} or more has one`,
  run: ({ records }) => {
    const hazards = hazardsOf(records[HAZOP_MATRIX])
    const layers = safetyLayersOf(records[SAFETY_CLOSURE], records)

    const needingLayer = hazards.filter(
      ({ id, initRisk }) =>
        id !== "" && initRisk !== undefined && initRisk >= HIGH_RISK_FROM
    )

    const uncovered = uncoveredHazardsOf(hazards, layers)
    const verifiedCount = layers.filter(({ isVerified }) => isVerified).length

    return {
      found: `${verifiedCount} of ${layers.length} verified, ${needingLayer.length - uncovered.length} of ${needingLayer.length} hazards covered`,
      ...allProblems(
        tooFew(layers.length, LEAST_SIS_LAYERS, "safety layers"),
        namedProblem(
          "Not complete",
          layers.flatMap(({ id, isComplete }) => (isComplete ? [] : [id]))
        ),
        // One that is not complete is named as that alone.
        namedProblem(
          "Not on the P&ID",
          layers.flatMap(({ id, isComplete, isPidSynced }) =>
            isComplete && !isPidSynced ? [id] : []
          )
        ),
        namedProblem(
          "Not verified",
          layers.flatMap(({ id, isComplete, isVerified }) =>
            isComplete && !isVerified ? [id] : []
          )
        ),
        namedProblem("No verified safety layer", uncovered)
      ),
    }
  },
}

export const hazopChecks: readonly GateCheck[] = [
  hazopClosed,
  safetyLayersVerified,
]
