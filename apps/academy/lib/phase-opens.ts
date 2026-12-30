import type { TeamKind } from "@/db/supervisor-lists"
import type { Workbook } from "@/db/workbook-list"
import {
  waitOfPart,
  waitOfPhase,
  type NamedPart,
  type ProjectStep,
} from "@/lib/next-step"
import { isApproved } from "@/lib/phase-state"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle, type ServiceTrack } from "@/lib/project-routes"
import { opensWhen, phasesOnRoad, type OpenedState } from "@/lib/road-progress"

type PhaseOpens = { opens: string; steps: ProjectStep[] }

// Why a phase is not open yet, and who must act, in the words of Overview: before the
// first one the parts of the set-up that are missing, and before any other the phase that
// comes before it on this project's road, which leaves out the skipped ones.
export function whyNotOpen({
  projectId,
  track,
  workbook,
  parts,
  opened,
  supervisor = "the supervisor",
  teamKind,
}: {
  projectId: string
  track: ServiceTrack
  workbook: Workbook
  parts: readonly NamedPart[]
  opened: readonly OpenedState[]
  supervisor?: string
  teamKind: TeamKind
}): PhaseOpens {
  const stateOf = (phase: { workbook: Workbook }) =>
    opened.find((each) => each.workbook === phase.workbook)?.state ?? "not_open"

  const road = phasesOnRoad(track, opened)

  const earlier = road.slice(
    0,
    road.findIndex((phase) => phase.workbook === workbook)
  )

  // One that a thesis-only pass left out after it was approved waits for nobody.
  const before =
    earlier.findLast((phase) => !isApproved(stateOf(phase))) ?? earlier.at(-1)

  if (!before) {
    return {
      opens: opensWhen(undefined),
      steps: parts
        .filter(({ part }) => !part.isDone)
        .map(({ name, href, part }) => ({
          title: name,
          href,
          ...waitOfPart(part, { supervisor, teamKind }),
        })),
    }
  }

  const state = stateOf(before)

  return {
    opens: opensWhen(before),
    steps: [
      {
        title: phaseTitle(before),
        href: phasePath(projectId, before.workbook),
        state,
        ...(waitOfPhase(state, supervisor) ?? { says: "", actor: "other" }),
      },
    ],
  }
}
