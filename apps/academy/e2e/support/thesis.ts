import type { JsonObject } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { PORTFOLIO_LOCK } from "@/lib/tool-id"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { openThesisOnly } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { passingLockAnswers } from "@/server/phases/testing-thesis"
import { lockProject } from "@/server/projects/with-project"

import {
  asPerson,
  makeFeasibilityReview,
  makeReadyProject,
  withDatabase,
} from "./data"

const EARLIER: readonly Workbook[] = ["02A", "02B", "02C", "02D", "02E", "02F"]

type Chapters = Readonly<Record<string, JsonObject>>

// A product design project whose last phase is open, with what its team wrote so far,
// by the ID of the chapter.
export async function makeThesis(chapters: Chapters = {}) {
  const made = await makeReadyProject()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: supervisor.id, projectId }
      const now = new Date()

      for (const [index, workbook] of EARLIER.entries()) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: EARLIER[index + 1] ?? "02G", now })
      }
    })

    for (const [id, values] of Object.entries(chapters)) {
      await saveScreen({
        ctx: asPerson(database, leader),
        input: { projectId, toolId: `02G-${id}`, values },
      })
    }
  })

  return made
}

// P7.3 with nothing wrong, on a project that makeThesis made.
export async function fillLock({
  project,
  leader,
}: Pick<Awaited<ReturnType<typeof makeThesis>>, "project" | "leader">) {
  const projectId = project.id

  await withDatabase(async (database) =>
    saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId,
        toolId: PORTFOLIO_LOCK,
        values: await passingLockAnswers(database, {
          projectId,
          by: leader.id,
        }),
      },
    })
  )
}

// Research that ended in its fifth phase, so that only the thesis is open.
export async function makeResearchThesis() {
  const made = await makeFeasibilityReview("Not Currently Feasible")
  const at = { projectId: made.project.id, workbook: "04E" }

  await withDatabase(async (database) => {
    const ctx = asPerson(database, made.supervisor)
    const { waitingId } = await readPhase({ ctx, input: at })

    await openThesisOnly({
      ctx,
      input: {
        ...at,
        submissionId: waitingId!,
        usedUp: [],
        reason: "The numbers are clear.",
      },
    })
  })

  return made
}
