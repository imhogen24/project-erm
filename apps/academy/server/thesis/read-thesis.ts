import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { DrawingValue } from "@imhogen/engine/fields/drawing-value"
import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"

import {
  besideCoverOf,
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
import {
  openProject,
  type OpenedProject,
  type Project,
} from "@/server/projects/with-project"

import {
  approvedWorkOf,
  type ApprovedFile,
  type ApprovedPart,
  type ApprovedPhase,
  type ProjectOnRoute,
} from "./approved-work"
import { chaptersNow } from "./left-out"
import { limitationsOf } from "./limitations"

// One pick as it is now: its approved answers with its screen and version, or only that it
// was removed.
export type ResolvedPart =
  | { code: string; isRemoved: true }
  | (Pick<
      ApprovedPart,
      "code" | "name" | "toolId" | "title" | "sections" | "holds"
    > & {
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
  // Everything the team answered in it.
  answers?: JsonObject
  cover?: DrawingValue
  besideCover?: DrawingValue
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
export function resolved<Item extends { code: string }>(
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

// The chapters that are registered, in the order the thesis has them.
const placedChaptersOf = async (database: Reader, project: ProjectOnRoute) =>
  (
    await chaptersNow(database, {
      projectId: project.id,
      track: project.serviceTrack,
    })
  ).filter(({ toolId }) => getTool(toolId))

// The last phase of a project as it stands, nothing until it has opened.
export const lastPhaseOf = async (database: Reader, project: ProjectOnRoute) =>
  (await phaseStatesOf(database, [project.id])).find(
    ({ workbook }) =>
      workbook === routes[project.serviceTrack].phases.at(-1)!.workbook
  )

// The chapters of a project's thesis and the limitations. It checks nobody's rights: the
// caller does. `only` reads the chapters of these screens alone, and no approved work
// but that of the phases they are about.
export async function thesisChaptersOf(
  database: Reader,
  project: ProjectOnRoute,
  only?: readonly string[]
): Promise<Pick<Thesis, "chapters" | "limitations">> {
  const { id: projectId, serviceTrack: track } = project
  const { workbook } = routes[track].phases.at(-1)!

  const placed = (await placedChaptersOf(database, project)).filter(
    ({ toolId }) => !only || only.includes(toolId)
  )

  if (placed.length === 0) {
    return { chapters: [] }
  }

  const records = await recordsOf(database, { projectId, track, workbook })

  const approved = await approvedWorkOf(
    database,
    project,
    placed.some(({ from }) => from.length === 0)
      ? undefined
      : placed.flatMap(({ from }) => from)
  )

  const chapters = placed.map((chapter): ThesisChapter => {
    const record = records.find(({ toolId }) => toolId === chapter.toolId)

    const work = approved.filter(
      ({ phase }) =>
        chapter.from.length === 0 || chapter.from.includes(phase.workbook)
    )

    return {
      ...chapter,
      recordId: record?.id,
      answers: record?.payload,
      isStarted: record !== undefined,
      cover: coverOf(record?.payload),
      besideCover: besideCoverOf(record?.payload),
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

  return { chapters, limitations: await limitationsOf(database, project) }
}

// Who approved the last phase, and when. Undefined while it is not approved.
export const lastApprovalOf = async (
  database: Reader,
  project: ProjectOnRoute,
  { state, workbook }: PhaseStateRow
): Promise<StoredApproval | undefined> =>
  isApproved(state)
    ? (await approvalsInForce(database, [project.id])).find(
        (approval) => approval.workbook === workbook
      )
    : undefined

// Reads the thesis of a project without checking who may read it: the caller
// has already checked. Undefined until the last phase has opened or while its
// chapters are not registered.
export async function unsafeReadThesis(
  database: Reader,
  project: Project
): Promise<Thesis | undefined> {
  const phase = routes[project.serviceTrack].phases.at(-1)!

  const standing = await lastPhaseOf(database, project)

  const { chapters, limitations } = await thesisChaptersOf(database, project)

  if (!standing || chapters.length === 0) {
    return undefined
  }

  return {
    project,
    phase,
    standing,
    chapters,
    totals: thesisTotals(chapters),
    limitations,
    approval: await lastApprovalOf(database, project, standing),
  }
}

// The thesis of a project: every chapter with its number, whether it is left out and
// why, and what was written in it. The page Thesis, its review and its PDF all read it
// here, so they never differ. Anyone with a role on the project may. It is refused as
// if it did not exist for anyone else, until the last phase has opened, and while its
// chapters are not registered (server/workbook-tools.ts). A chapter that is left out
// shows nothing of what was written in it. For a caller that has a transaction.
export async function thesisIn({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<Thesis & { opened: OpenedProject }> {
  const { database } = ctx
  const opened = await openProject({ ctx, input: { projectId } })
  const thesis = await unsafeReadThesis(database, opened.project)

  if (!thesis) {
    throw projectNotFound()
  }

  return { opened, ...thesis }
}

// Refuses what `thesisIn` refuses, without reading the thesis, so a page knows whether
// there is one before it sends anything.
export async function checkHasThesis({
  ctx,
  input,
}: {
  ctx: ActionContext
  input: { projectId: string }
}) {
  const { project } = await openProject({ ctx, input })

  if (
    !(await lastPhaseOf(ctx.database, project)) ||
    (await placedChaptersOf(ctx.database, project)).length === 0
  ) {
    throw projectNotFound()
  }
}

// The thesis as `thesisIn` reads it, all of it at one moment, so a phase approved meanwhile is never half of
// each.
export async function readThesis({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<Thesis> {
  return database.transaction(
    (transaction) => thesisIn({ ctx: { database: transaction, actor }, input }),
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
