import type { Reader } from "@imhogen/engine/permissions"

import type { FailedTest, PhaseResult, UsedUp } from "@/db/project-lists"
import { linkedRefusal } from "@/lib/linked-projects"
import { skippedPhases } from "@/lib/phase-road"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import type { Project } from "@/server/projects/with-project"

import { approvalsInForce } from "./approvals"
import { phasesOf } from "./read-phases"

type OnRoute = Pick<Project, "id" | "serviceTrack">

// Why this project may not feed a linked project, as the sentence to show, or
// undefined. Whoever starts a linked project, or sends machine details back to a
// process project, asks this inside that change, with the project locked. It checks
// nobody's rights: the caller does.
export const whyNotLinked = async (
  database: Reader,
  { id, serviceTrack: track }: OnRoute
): Promise<string | undefined> =>
  linkedRefusal({ track, approvals: await approvalsInForce(database, [id]) })

export type ThesisOnlyPass = {
  phase: Phase
  result: PhaseResult
  usedUp: UsedUp[]
  // The tests that still failed, with the team's texts, for a pass given for them: what
  // the thesis says under limitations and future work.
  failedTests: FailedTest[]
  reason: string
  by: string
  at: Date
}

// A project's thesis-only passes in force, in the order of its route, and the phases
// that are left out: for the thesis, which says what was not done and why. It checks
// nobody's rights: the caller does.
export async function thesisOnlyPassesOf(
  database: Reader,
  { id, serviceTrack: track }: OnRoute
): Promise<{ passes: ThesisOnlyPass[]; skipped: Phase[] }> {
  const approvals = await approvalsInForce(database, [id])
  const phases = await phasesOf(database, id)

  const passes = approvals.flatMap(
    ({
      workbook,
      isThesisOnly,
      result,
      usedUp,
      failedTests,
      reason,
      by,
      at,
    }) => {
      const phase = phaseOfRoute(track, workbook)

      return phase && isThesisOnly && result && reason
        ? [
            {
              phase,
              result,
              usedUp: usedUp ?? [],
              failedTests: failedTests ?? [],
              reason,
              by,
              at,
            },
          ]
        : []
    }
  )

  return {
    passes: passes.toSorted(
      (one, other) => one.phase.number - other.phase.number
    ),
    skipped: skippedPhases({ track, phases, approvals }),
  }
}
