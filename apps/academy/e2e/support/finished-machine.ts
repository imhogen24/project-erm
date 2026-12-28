import { createFakeTransport } from "@imhogen/engine/email"

import { projectPath } from "@/lib/project-paths"
import { atKnust } from "@/scripts/db/seed-data"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "@/scripts/db/seed-factory-layout"
import { fillScreens } from "@/scripts/db/seed-screens"
import { changeLimit } from "@/server/limits/change-limit"
import { passPhases, putInLastReview } from "@/server/linked/testing-finished"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"

import { withDatabase } from "./data"
import { makeStartedProject } from "./linked"

// A line with an open layout, the sheet's answers on it, and the project of its EQ-02
// with its final approval. The observer is only on the second.
export async function makeFinishedMachine() {
  const made = await makeStartedProject()
  const { project, linked, leader, supervisor } = made

  await withDatabase(async (database) => {
    const lecturer = {
      database,
      actor: supervisor.id,
      transport: createFakeTransport(),
    }

    await passPhases(
      database,
      { projectId: project.id, by: supervisor.id },
      "03E",
      "03F"
    )
    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: factoryLayoutRecords({
          name: leader.name,
          email: leader.email,
          details: atKnust("student", "+233 20 000 0000"),
        }),
      },
      async () => leader.id
    )
    await changeLimit({
      ctx: lecturer,
      input: { projectId: project.id, ...sampleTargetThroughput },
    })
    await putInLastReview(database, { projectId: linked.id, by: leader.id })

    const at = { projectId: linked.id, workbook: "02G" as const }
    const { waitingId } = await readPhase({ ctx: lecturer, input: at })

    await approvePhase({
      ctx: lecturer,
      input: { ...at, submissionId: waitingId! },
    })
  })

  const path = projectPath(project.id)

  return {
    ...made,
    pages: {
      linked: `${path}/linked`,
      finished: `${path}/linked/EQ-02/finished`,
      space: `${path}/tools/03F-P6.1`,
      phase: `${path}/phases/03F`,
      origin: `${linked.path}/linked`,
    },
  }
}
