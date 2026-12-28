import { toolRecords } from "@/db/schema"
import { MASTER_BOM, MASTER_SPEC } from "@/lib/tool-id"
import { sampleMasterBomSaved } from "@/samples/parts"
import { samplePrototypePhase, sampleTestedSpec } from "@/samples/prototype"
import { changeLimit } from "@/server/limits/change-limit"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { lockProject } from "@/server/projects/with-project"

import { asPerson, makeReadyProject, withDatabase } from "./data"

// A product design project whose sixth phase is open, with its three screens filled in,
// the specification and the parts list they pick from, and a prototype budget cap of
// GHS 4,500.
// Everything has passed, unless other answers are given.
export async function makePrototype(
  answers?: Parameters<typeof samplePrototypePhase>[0]
) {
  const made = await makeReadyProject()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: supervisor.id, projectId }
      const now = new Date()

      for (const [workbook, next] of [
        ["02A", "02B"],
        ["02B", "02C"],
        ["02C", "02D"],
        ["02D", "02E"],
        ["02E", "02F"],
      ] as const) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }
    })
    await database.insert(toolRecords).values(
      [
        { toolId: MASTER_SPEC, payload: sampleTestedSpec },
        { toolId: MASTER_BOM, payload: sampleMasterBomSaved },
      ].map((record) => ({ ...record, projectId, state: "locked" as const }))
    )
    await changeLimit({
      ctx: asPerson(database, supervisor),
      input: {
        projectId,
        limit: "prototype_budget_cap",
        value: "4500",
        reason: "The department pays up to this amount.",
      },
    })

    for (const [toolId, values] of samplePrototypePhase(answers)) {
      await saveScreen({
        ctx: asPerson(database, leader),
        input: { projectId, toolId, values },
      })
    }
  })

  return made
}
