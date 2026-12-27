import type { ActionContext } from "@imhogen/engine/context"
import type { DrawingValue } from "@imhogen/engine/fields/drawing-value"
import { getTool } from "@imhogen/engine/tools/registry"

import {
  coverOf,
  filesOf,
  pagesOf,
  referencesOf,
  sectionsOf,
  type References,
  type Section,
} from "@/lib/chapter-problems"
import { isApproved } from "@/lib/phase-state"
import { routes, type Phase } from "@/lib/project-routes"
import {
  thesisTotals,
  type Limitations,
  type ListedChapter,
} from "@/lib/thesis"
import {
  approvalsInForce,
  type StoredApproval,
} from "@/server/phases/approvals"
import { recordsOf } from "@/server/phases/phase-work"
import { phaseStatesOf, type PhaseStateRow } from "@/server/phases/phase-states"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject, type Project } from "@/server/projects/with-project"

import {
  approvedWorkOf,
  type ApprovedFile,
  type ApprovedPart,
  type ApprovedPhase,
} from "./approved-work"
import { chaptersNow } from "./left-out"
import { limitationsOf } from "./limitations"

// One pick as it is now: its approved answers with its screen and version, or only that it
// was removed.
export type ResolvedPart =
  | { code: string; isRemoved: true }
  | (Pick<ApprovedPart, "code" | "name" | "toolId" | "title" | "sections"> & {
      isRemoved: false
      phase: Phase
      version: number
      isKept: boolean
    })

export type ResolvedFile =
  | { code: string; isRemoved: true }
  | (Pick<ApprovedFile, "code" | "name" | "toolId" | "fileId" | "fileName"> & {
      isRemoved: false
      phase: Phase
      version: number
      isKept: boolean
    })

// A chapter as the thesis has it.
export type ThesisChapter = ListedChapter & {
  // Nobody started it, or it is left out, while there is none.
  recordId?: string
  cover?: DrawingValue
  sections: (Section & { approved: ResolvedPart[] })[]
  // The files the appendix attaches.
  files: ResolvedFile[]
  references: References
}

export type Thesis = {
  project: Project
  // The last phase of the route, which the chapters are in.
  phase: Phase
  standing: PhaseStateRow
  chapters: ThesisChapter[]
  totals: ReturnType<typeof thesisTotals>
  // What the chapter marked L must name. Left out without a thesis-only pass.
  limitations?: Limitations
  // Who approved the last phase, and when. Left out while it is not approved.
  approval?: Pick<StoredApproval, "by" | "at">
}

// The picks of a list by what the chapter may pick. One that is not there gives nothing
// but its code.
function resolved<Item extends { code: string }>(
  codes: readonly string[],
  work: readonly ApprovedPhase[],
  itemsOf: (phase: ApprovedPhase) => readonly Item[]
) {
  return codes.map((code) => {
    for (const each of work) {
      const item = itemsOf(each).find((one) => one.code === code)

      if (item && each.version !== undefined) {
        const { phase, version, isKept } = each

        return { ...item, isRemoved: false as const, phase, version, isKept }
      }
    }

    return { code, isRemoved: true as const }
  })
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

      const approved = await approvedWorkOf(transaction, project)

      const chapters = placed.map((chapter): ThesisChapter => {
        const record = records.find(({ toolId }) => toolId === chapter.toolId)

        const work = approved.filter(
          ({ phase: { workbook } }) =>
            chapter.from.length === 0 || chapter.from.includes(workbook)
        )

        return {
          ...chapter,
          recordId: record?.id,
          isStarted: record !== undefined,
          cover: coverOf(record?.payload),
          sections: sectionsOf(record?.payload).map((section) => ({
            ...section,
            approved: resolved(section.picks, work, ({ parts }) => parts),
          })),
          files: resolved(filesOf(record?.payload), work, ({ files }) => files),
          references: referencesOf(record?.payload),
          work:
            chapter.from.length === 0
              ? []
              : work.map(({ phase: about, isSkipped, version }) => ({
                  phase: about,
                  isSkipped,
                  version,
                })),
          pages: pagesOf(record?.payload),
        }
      })

      return {
        project,
        phase,
        standing,
        chapters,
        totals: thesisTotals(chapters),
        limitations: await limitationsOf(transaction, project),
        approval: isApproved(standing.state)
          ? (await approvalsInForce(transaction, [projectId])).find(
              ({ workbook }) => workbook === phase.workbook
            )
          : undefined,
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
