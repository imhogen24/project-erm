import {
  suggestedScreens,
  suggestSolutions,
} from "@/scripts/db/samples/rdp-484"
import {
  questionConcepts,
  questionedScreens,
} from "@/scripts/db/samples/rdp-485"
import { mensahBonsu } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"

import { makeApprovedPhase, putOnPlan, withDatabase } from "./data"

// A project of its own that looks as the sample with suggested solutions does: three
// suggestions wait on Function Structure and three on Morph Matrix.
export async function makeSuggestedSolutions() {
  const made = await makeApprovedPhase()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    await fillScreens(
      database,
      {
        projectId: project.id,
        // Its drawings are files of its own.
        requestId: project.id,
        records: suggestedScreens,
      },
      async () => leader.id
    )
    await suggestSolutions(database, { projectId: project.id, lead: leader.id })
  })

  return made
}

// The same as the sample with questioned scores: three notes wait on Concept Synthesis and
// five on Believe & Pugh.
export async function makeQuestionedScores() {
  const made = await makeApprovedPhase()
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: questionedScreens(mensahBonsu),
      },
      async () => leader.id
    )
    await questionConcepts(database, { projectId: project.id, lead: leader.id })
  })

  return made
}
