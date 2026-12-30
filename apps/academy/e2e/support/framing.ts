import type { JsonObject } from "@/db/schema"
import { saveScreen } from "@/server/phases/save-screen"

import { asPerson, putOnPlan, withDatabase } from "./data"
import type { makeProcessProject } from "./process"

// After ./data, which loads every sample.
import { checkFraming, framedAnswers } from "@/scripts/db/samples/rdp-482"

export type Made = Pick<
  Awaited<ReturnType<typeof makeProcessProject>>,
  "project" | "leader" | "supervisor"
>

// Puts the team on Studio AI with these screens of the sample, and what waits on them.
export async function framed<Built extends Made>(
  made: Built,
  toolIds: readonly (keyof typeof framedAnswers)[]
): Promise<Built> {
  const projectId = made.project.id

  await putOnPlan(made.project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    for (const toolId of toolIds) {
      const values: JsonObject = framedAnswers[toolId]

      await saveScreen({
        ctx: asPerson(database, made.leader),
        input: { projectId, toolId, values },
      })
    }

    await checkFraming(database, { projectId, lead: made.leader.id })
  })

  return made
}
