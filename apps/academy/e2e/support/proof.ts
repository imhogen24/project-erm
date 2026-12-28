import type { Workbook } from "@/db/workbook-list"
import { fillProof } from "@/scripts/db/seed-proof"
import { changeLimit } from "@/server/limits/change-limit"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { lockProject } from "@/server/projects/with-project"

import { asPerson, openFeasibility, withDatabase } from "./data"

// A research project whose seventh phase is open, with its three screens filled in as the
// sample has them and a budget of GHS 12,500.
export async function makeProof() {
  const made = await openFeasibility()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: supervisor.id, projectId }

      const steps: [Workbook, Workbook][] = [
        ["04E", "04F"],
        ["04F", "04G"],
      ]

      for (const [workbook, next] of steps) {
        const now = new Date()

        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }
    })

    await changeLimit({
      ctx: asPerson(database, supervisor),
      input: {
        projectId,
        limit: "max_poc_budget",
        value: "12500",
        reason: "The department pays up to this.",
      },
    })

    await fillProof({
      database,
      projectId,
      save: (toolId, values) =>
        saveScreen({
          ctx: asPerson(database, leader),
          input: { projectId, toolId, values },
        }),
    })
  })

  return made
}
