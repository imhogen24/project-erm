import type { ActionContext } from "@imhogen/engine/context"
import { getTool } from "@imhogen/engine/tools/registry"

import {
  coverOf,
  pagesOf,
  sectionsOf,
  type ThesisChapter,
} from "@/lib/chapter-problems"
import { routes, type Phase } from "@/lib/project-routes"
import { thesisTotals } from "@/lib/thesis"
import { recordsOf } from "@/server/phases/phase-work"
import { phaseStatesOf, type PhaseStateRow } from "@/server/phases/phase-states"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject, type Project } from "@/server/projects/with-project"

import { chaptersNow } from "./left-out"

export type Thesis = {
  project: Project
  // The last phase of the route, which the chapters are in.
  phase: Phase
  standing: PhaseStateRow
  chapters: ThesisChapter[]
  totals: ReturnType<typeof thesisTotals>
}

// The thesis of a project: every chapter with its number, whether it is left out and
// why, and what was written in it. The page Thesis, its review and its PDF all read it
// here, so they never differ. Anyone with a role on the project may. It is refused as
// if it did not exist for anyone else, until the last phase has opened, and while its
// chapters are not registered (server/workbook-tools.ts). A chapter that is left out
// shows nothing of what was written in it.
export async function readThesis({
  ctx: { database, actor },
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<Thesis> {
  // All of it at one moment, so a phase approved meanwhile is never half of each.
  return database.transaction(
    async (transaction) => {
      const { project } = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const track = project.serviceTrack
      const phase = routes[track].phases.at(-1)!

      const standing = (await phaseStatesOf(transaction, [projectId])).find(
        ({ workbook }) => workbook === phase.workbook
      )

      const placed = (
        await chaptersNow(transaction, { projectId, track })
      ).filter(({ toolId }) => getTool(toolId))

      if (!standing || placed.length === 0) {
        throw projectNotFound()
      }

      const records = await recordsOf(transaction, {
        projectId,
        track,
        workbook: phase.workbook,
      })

      const chapters = placed.map((chapter): ThesisChapter => {
        const record = records.find(({ toolId }) => toolId === chapter.toolId)

        return {
          ...chapter,
          recordId: record?.id,
          isStarted: record !== undefined,
          cover: coverOf(record?.payload),
          sections: sectionsOf(record?.payload),
          pages: pagesOf(record?.payload),
        }
      })

      return {
        project,
        phase,
        standing,
        chapters,
        totals: thesisTotals(chapters),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
