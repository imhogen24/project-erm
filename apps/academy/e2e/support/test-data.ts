import { DOE_PLAN } from "@/lib/tool-id"
import { experimentAnswers } from "@/scripts/db/seed-experiments"
import { saveScreen } from "@/server/phases/save-screen"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { approvePlan } from "@/server/test-plan/review-plan"

import { asPerson, withDatabase } from "./data"
import { makeTestPlan } from "./doe-plan"

// The same project with its plan approved and the screens after it filled in as the
// sample has them, so testing is cleared.
export async function makeTestData() {
  const made = await makeTestPlan({ isAsked: true })
  const projectId = made.project.id

  await withDatabase(async (database) => {
    const lecturer = asPerson(database, made.supervisor)
    const { hash } = await readTestPlan({ ctx: lecturer, input: { projectId } })

    await approvePlan({ ctx: lecturer, input: { projectId, hash: hash! } })

    for (const { toolId, values } of experimentAnswers("Supported")) {
      if (toolId !== DOE_PLAN) {
        await saveScreen({
          ctx: asPerson(database, made.leader),
          input: { projectId, toolId, values },
        })
      }
    }
  })

  return made
}
