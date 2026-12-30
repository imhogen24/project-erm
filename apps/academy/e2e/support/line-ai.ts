import {
  looseInstructionRecords,
  openHazardRecords,
  writtenAnswers,
  writtenProvider,
} from "@/scripts/db/samples/rdp-493"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust, type SeedScreens } from "@/scripts/db/seed-data"
import { equipmentPhaseRecords } from "@/scripts/db/seed-equipment"
import { fillScreens } from "@/scripts/db/seed-screens"
import { checkScreen } from "@/server/ai-check/check-screen"
import { movePhase, openPhase } from "@/server/phases/change-phases"

import {
  asPerson,
  makeApprovedLine,
  makeLineWithFlow,
  putOnPlan,
  withDatabase,
} from "./data"

type Line = Pick<
  Awaited<ReturnType<typeof makeApprovedLine>>,
  "project" | "leader" | "supervisor"
>

const writerOf = ({ leader }: Line) => ({
  name: leader.name,
  email: leader.email,
  details: atKnust("student", "+233 20 000 0000"),
})

const fill = ({ project, leader }: Line, records: SeedScreens["records"]) =>
  withDatabase((database) =>
    fillScreens(
      database,
      { projectId: project.id, requestId: project.id, records },
      async () => leader.id
    )
  )

// Puts the line on Studio AI, with what an AI would say waiting on these screens.
async function withSuggestions<Made extends Line>(
  made: Made,
  toolIds: (keyof typeof writtenAnswers)[]
): Promise<Made> {
  const { project, leader } = made

  await putOnPlan(project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    for (const toolId of toolIds) {
      await checkScreen({
        ctx: asPerson(database, leader),
        input: { projectId: project.id, toolId },
        provider: writtenProvider(writtenAnswers[toolId]),
      })
    }
  })

  return made
}

// The three lines of the sample of RDP-493, each a project of its own.
export async function makeSmallMotorLine() {
  const made = await makeLineWithFlow()

  await fill(made, equipmentPhaseRecords(writerOf(made)))

  return withSuggestions(made, ["03D-P4.1", "03D-P4.2"])
}

export async function makeOpenHazardLine() {
  const made = await makeApprovedLine()

  await fill(made, openHazardRecords(writerOf(made)))

  return withSuggestions(made, ["03E-P5.2", "03E-P5.3"])
}

export async function makeLooseInstructions() {
  const made = await makeApprovedLine()
  const { project, supervisor } = made

  await fill(made, controlPhaseRecords(writerOf(made)))
  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      for (const [workbook, next] of [
        ["03E", "03F"],
        ["03F", "03G"],
      ] as const) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }
    })
  )
  await fill(made, looseInstructionRecords(writerOf(made)))

  return withSuggestions(made, ["03G-P7.1", "03G-P7.2"])
}
