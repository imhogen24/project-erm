import type { JsonObject } from "@imhogen/engine/db/schema"

import { firstById } from "@/lib/first-by-id"
import { tableOf, type GateWork } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"
import { DOE_PLAN } from "@/lib/tool-id"

import { factors, textOf } from "./doe-tables"
import { plannedRuns } from "./doe-values"
import { loggedRuns } from "./raw-data-values"
import { EXCLUDED } from "./run-log-table"

// The levels each run of P6.3 reached beside those P6.1 planned for it.

// In percent of the planned level. Exactly this much is still reached.
const MOST_DIFFERENCE = 5

export type ReachedLevel = {
  run: string
  isExcluded: boolean
  factor: string
  unit: string
  planned: number
  // Undefined while nothing is typed.
  reached: number | undefined
}

export const isMissed = (planned: number, reached: number): boolean =>
  planned !== 0 &&
  rounded((Math.abs(reached - planned) / Math.abs(planned)) * 100) >
    MOST_DIFFERENCE

// `payload` is that of P6.3 as it is typed or saved, and `work` holds the plan.
export function reachedLevels(
  payload: JsonObject,
  work: Pick<GateWork, "records" | "limits">
): ReachedLevel[] {
  const plan = work.records[DOE_PLAN]
  const logged = firstById(loggedRuns(payload, work))

  const units = new Map(
    tableOf(plan, factors.field.key).map((row) => [
      textOf(row, "id"),
      textOf(row, "unit"),
    ])
  )

  return plannedRuns(plan).flatMap(({ id: run, levels }) => {
    const found = logged.get(run)

    return [...levels].map(([factor, planned]) => ({
      run,
      isExcluded: found?.status === EXCLUDED,
      factor,
      unit: units.get(factor) ?? "",
      planned,
      reached: found?.values.get(factor),
    }))
  })
}
