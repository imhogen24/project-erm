import { getTool } from "@imhogen/engine/tools/registry"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNull, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type { MarkedChange, PhaseState } from "@/db/project-lists"
import {
  people,
  phaseChangeRequests,
  phaseMarks,
  phaseVersions,
  projectPhases,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { OpenMark } from "@/lib/phase-changes"
import { markStatus, type MarkStatus } from "@/lib/phase-marks"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"

import { phaseOfTool } from "./read-phases"

type Screen = { toolId: string; name: string }

// One field that changed, with the screens that used it.
export type ShownChange = {
  screen: Screen
  field: string
  label: string
  // Left out for a table, a drawing or a file.
  values?: { was: string; now: string }
}

type Said = { text: string; by: string; at: Date }

// A mark as its phase's page shows it.
export type MarkView = {
  id: string
  changedIn: { phase: Phase; version: number; at: Date }
  // The number of the version from before the change.
  before: number
  changes: (ShownChange & { usedIn: string[] })[]
  usedIn: Screen[]
  status: MarkStatus
  answer?: Said
  // The supervisor's words, while they asked again and nobody answered.
  comment?: Said
  // Without a version, the supervisor agreed.
  closed?: { by: string; at: Date; version?: number }
}

const screenOf = (toolId: string): Screen => ({
  toolId,
  name: getTool(toolId)?.name ?? "",
})

export const shownChange = ({
  toolId,
  ...change
}: Omit<MarkedChange, "usedIn">): ShownChange => ({
  ...change,
  screen: screenOf(toolId),
})

const said = (
  text: string | null,
  by: string | null,
  at: Date | null
): Said | undefined => (text && by && at ? { text, by, at } : undefined)

// The marks on a phase, the oldest first, closed ones too. A skipped phase shows none.
export async function marksOf(
  database: Reader,
  {
    projectId,
    track,
    workbook,
    state,
  }: {
    projectId: string
    track: ServiceTrack
    workbook: Workbook
    // The phase's own, which the status of a mark follows.
    state: PhaseState
  }
): Promise<MarkView[]> {
  if (state === "skipped") {
    return []
  }

  const answerer = alias(people, "answerer")
  const asker = alias(people, "asker")
  const closer = alias(people, "closer")

  const rows = await database
    .select({
      mark: phaseMarks,
      request: phaseChangeRequests,
      before: phaseVersions.number,
      answeredBy: answerer.name,
      askedAgainBy: asker.name,
      closedBy: closer.name,
    })
    .from(phaseMarks)
    .innerJoin(
      phaseChangeRequests,
      eq(phaseChangeRequests.id, phaseMarks.changeRequestId)
    )
    .innerJoin(
      phaseVersions,
      eq(phaseVersions.id, phaseChangeRequests.replacesVersionId)
    )
    .leftJoin(answerer, eq(answerer.id, phaseMarks.answeredBy))
    .leftJoin(asker, eq(asker.id, phaseMarks.askedAgainBy))
    .leftJoin(closer, eq(closer.id, phaseMarks.closedBy))
    .where(
      and(
        eq(phaseMarks.projectId, projectId),
        eq(phaseMarks.workbook, workbook)
      )
    )
    .orderBy(asc(phaseMarks.markedAt), asc(phaseMarks.id))

  return rows.map(({ mark, request, before, ...by }) => ({
    id: mark.id,
    changedIn: {
      // Its route is fixed from the first submission on, and a mark is made only as a
      // change is applied.
      phase: phaseOfRoute(track, request.workbook)!,
      version: request.appliedVersion!,
      at: request.appliedAt!,
    },
    before,
    changes: mark.changes.map((change) => ({
      ...shownChange(change),
      usedIn: change.usedIn,
    })),
    usedIn: [...new Set(mark.changes.flatMap(({ usedIn }) => usedIn))].map(
      screenOf
    ),
    status: markStatus(mark, state),
    answer: said(mark.answer, by.answeredBy, mark.answeredAt),
    comment: said(mark.comment, by.askedAgainBy, mark.askedAgainAt),
    closed:
      by.closedBy && mark.closedAt
        ? {
            by: by.closedBy,
            at: mark.closedAt,
            version: mark.closedVersion ?? undefined,
          }
        : undefined,
  }))
}

// The marks of a project that are not closed, for what they stop, and for its page.
// Those on a skipped phase wait until it opens again.
export async function openMarksOf(
  database: Reader,
  projectId: string
): Promise<OpenMark[]> {
  const rows = await database
    .select({
      workbook: phaseMarks.workbook,
      changedIn: phaseChangeRequests.workbook,
      answeredAt: phaseMarks.answeredAt,
    })
    .from(phaseMarks)
    .innerJoin(
      phaseChangeRequests,
      eq(phaseChangeRequests.id, phaseMarks.changeRequestId)
    )
    .innerJoin(
      projectPhases,
      and(
        eq(projectPhases.projectId, phaseMarks.projectId),
        eq(projectPhases.workbook, phaseMarks.workbook)
      )
    )
    .where(
      and(
        eq(phaseMarks.projectId, projectId),
        isNull(phaseMarks.closedAt),
        ne(projectPhases.state, "skipped")
      )
    )

  return rows.map(({ answeredAt, ...mark }) => ({
    ...mark,
    isAnswered: answeredAt !== null,
  }))
}

// What changed since one screen used it, by the mark.
export type ScreenMark = {
  id: string
  changedIn: Phase
  before: number
  changes: ShownChange[]
}

// The open marks about one screen, the oldest first, for the notes above its sheet.
export async function marksOnScreen(
  database: Reader,
  {
    toolId,
    ...of
  }: Omit<Parameters<typeof marksOf>[1], "state"> & { toolId: string }
): Promise<ScreenMark[]> {
  const phase = await phaseOfTool(database, of.projectId, toolId)

  if (!phase) {
    return []
  }

  return (await marksOf(database, { ...of, state: phase.state })).flatMap(
    ({ id, changedIn, before, changes, closed }) => {
      const used = changes.filter(({ usedIn }) => usedIn.includes(toolId))

      return closed || used.length === 0
        ? []
        : [{ id, changedIn: changedIn.phase, before, changes: used }]
    }
  )
}
