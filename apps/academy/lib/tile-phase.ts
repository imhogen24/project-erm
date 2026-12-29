import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { ShownPhaseState } from "@/lib/phase-state"
import { phaseOfRoute } from "@/lib/project-routes"

export type TilePhase = { number: number; state: ShownPhaseState }

// The phase that opened last on a project, as shown on a tile in Your projects
// and in a row of Team overview. `phases` is oldest first, as `phaseStatesOf`
// returns them.
export function tilePhaseOf(
  project: { id: string; serviceTrack: ServiceTrack },
  phases: readonly {
    projectId: string
    workbook: Workbook
    state: ShownPhaseState
  }[]
): TilePhase | undefined {
  const newest = phases.findLast(({ projectId }) => projectId === project.id)
  const phase = newest && phaseOfRoute(project.serviceTrack, newest.workbook)

  return phase && { number: phase.number, state: newest.state }
}
