import type { PhaseChangeRequest } from "@/db/schema"
import { linkedPath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"
import { resultsIn } from "@/lib/results"
import { leaderOf } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import type { InProject } from "@/server/projects/with-project"

import { linkRules } from "./link-rules"
import { resultsOfProject, resultsOfVersion } from "./project-results"
import { whyNotStart } from "./why-not-start"

// Tells the leader that a phase which was just approved has results that can start a
// linked project. After a change, only when one of them was not in the version before.
// Call it once the phase is approved, in the same transaction.
export async function tellResultsReady(
  inside: InProject,
  phase: Phase,
  change?: Pick<PhaseChangeRequest, "replacesVersionId">
): Promise<void> {
  const { transaction, actor, project } = inside

  if (!resultsIn(phase.workbook)) {
    return
  }

  const ready: string[] = []

  for (const each of await resultsOfProject(transaction, project)) {
    if (
      each.phase.workbook === phase.workbook &&
      !(await whyNotStart(transaction, inside, each, linkRules))
    ) {
      ready.push(each.result.id)
    }
  }

  const before = change?.replacesVersionId
    ? await resultsOfVersion(
        transaction,
        project,
        phase,
        change.replacesVersionId
      )
    : []

  if (ready.every((id) => before.some((result) => result.id === id))) {
    return
  }

  const leader = await leaderOf(transaction, project.id)

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: leader ? [leader] : [],
      kind: "results_ready",
      title: `${ready.length} ${ready.length === 1 ? "result" : "results"} can start a linked project`,
      text: project.name,
      path: linkedPath(project.id),
    }
  )
}
