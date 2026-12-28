import { personProjectRoles } from "@/db/schema"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  SENSITIVITY_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { sampleCriteria, sampleRegistry } from "@/scripts/db/seed-benchmark"
import { sampleMcda, sampleSensitivity } from "@/scripts/db/seed-mcda"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { lockProject } from "@/server/projects/with-project"

import {
  makeReadyProject,
  openFieldInvestigation,
  saveAs,
  withDatabase,
} from "./data"

// A research project in its fourth phase, with the sheet's sample on its
// first two screens. The leader holds PL, DE and AN.
export async function makeComparison() {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })
  const { project, leader, supervisor } = made

  await openFieldInvestigation(made)
  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      for (const [workbook, next] of [
        ["04B", "04C"],
        ["04C", "04D"],
      ] as const) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }

      await transaction
        .insert(personProjectRoles)
        .values([
          { projectId: project.id, personId: leader.id, role: "DE" },
          { projectId: project.id, personId: leader.id, role: "AN" },
        ])
        .onConflictDoNothing()
    })
  )
  await saveAs(leader, project.id, CRITERIA_AND_WEIGHTS, sampleCriteria)
  await saveAs(leader, project.id, TECH_REGISTRY, sampleRegistry)

  return made
}

// The same with the two screens after them, but for the canvas.
export async function makeRankedComparison() {
  const made = await makeComparison()
  const { project, leader } = made

  await saveAs(leader, project.id, NORMALIZED_MCDA, sampleMcda)
  await saveAs(leader, project.id, SENSITIVITY_AND_GAPS, sampleSensitivity)

  return made
}
