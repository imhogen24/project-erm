import type { ActionContext } from "@imhogen/engine/context"
import { getTool } from "@imhogen/engine/tools/registry"

import { routes } from "@/lib/project-routes"
import { writtenSlides, type Slide } from "@/lib/slides"
import { toolIdOf } from "@/lib/tool-id"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import { chapterRecord } from "@/server/thesis/draft/chapter-record"
import {
  lastApprovalOf,
  lastPhaseOf,
  resolved,
  type ResolvedPart,
  type Thesis,
} from "@/server/thesis/read-thesis"

export type SlidesNow = Pick<Thesis, "standing" | "approval"> & {
  opened: OpenedProject
  // Those somebody wrote something on, each with its part as it is approved now.
  slides: (Slide & { approved?: ResolvedPart })[]
}

// The slides of a project, all of it at one moment. Anyone with a role on the project may
// read them. It is refused as if they did not exist for anyone else, until the last phase
// has opened, and while there is no slide.
export const readSlides = ({
  ctx: { database, actor },
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<SlidesNow> =>
  database.transaction(
    async (transaction) => {
      const opened = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const { project } = opened
      const { workbook } = routes[project.serviceTrack].phases.at(-1)!
      const toolId = toolIdOf(workbook, "SLIDES")
      const standing = await lastPhaseOf(transaction, project)

      if (!standing || !getTool(toolId)) {
        throw projectNotFound()
      }

      const record = await chapterRecord(transaction, projectId, toolId)
      const slides = writtenSlides(record?.payload)

      if (slides.length === 0) {
        throw projectNotFound()
      }

      const work = await approvedWorkOf(transaction, project)

      return {
        opened,
        standing,
        approval: await lastApprovalOf(transaction, project, standing),
        slides: slides.map((slide) => ({
          ...slide,
          approved: resolved(
            slide.part === undefined ? [] : [slide.part],
            work,
            ({ parts }) => parts
          )[0],
        })),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
