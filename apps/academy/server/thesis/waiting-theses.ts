import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"

import {
  chapterReviews,
  defenceFeedback,
  projectPhases,
  projects,
  type ServiceTrack,
} from "@/db/schema"
import { isLastWorkbook, phaseOfRoute } from "@/lib/project-routes"
import { feedbackId } from "@/lib/thesis-feedback"
import type { WaitingThesis } from "@/lib/thesis-shown"

import { reviewedChaptersOf } from "./reviewed-chapters"

// A thesis in which something may wait: chapters that were handed over and that nobody
// decided, also those an edit took back since, and answers to feedback.
export type HandedThesis = {
  project: WaitingThesis["project"]
  serviceTrack: ServiceTrack
  // The last hand-over first, as an edit most likely took back an older one.
  toolIds: string[]
  answers: { id: string; at: Date }[]
}

// Those of these projects, each once: only of projects under way, while their last
// phase is open. It reads no chapter.
export async function handedTheses(
  database: Reader,
  projectIds: string[]
): Promise<HandedThesis[]> {
  if (projectIds.length === 0) {
    return []
  }

  const open = await database
    .select({
      id: projects.id,
      name: projects.name,
      code: projects.requestId,
      serviceTrack: projects.serviceTrack,
      workbook: projectPhases.workbook,
    })
    .from(projectPhases)
    .innerJoin(projects, eq(projects.id, projectPhases.projectId))
    .where(
      and(
        inArray(projects.id, projectIds),
        eq(projects.status, "active"),
        eq(projectPhases.state, "open")
      )
    )

  const writing = open.filter(
    ({ serviceTrack, workbook }) =>
      isLastWorkbook(workbook) && phaseOfRoute(serviceTrack, workbook)
  )

  if (writing.length === 0) {
    return []
  }

  const ids = writing.map(({ id }) => id)

  const handedOver = await database
    .select({
      projectId: chapterReviews.projectId,
      toolId: chapterReviews.toolId,
    })
    .from(chapterReviews)
    .where(
      and(
        inArray(chapterReviews.projectId, ids),
        isNull(chapterReviews.decision),
        isNull(chapterReviews.replacedAt)
      )
    )
    .orderBy(desc(chapterReviews.handedOverAt), asc(chapterReviews.toolId))

  const answered = await database
    .select({
      projectId: defenceFeedback.projectId,
      number: defenceFeedback.number,
      answeredAt: defenceFeedback.answeredAt,
    })
    .from(defenceFeedback)
    .where(
      and(
        inArray(defenceFeedback.projectId, ids),
        isNotNull(defenceFeedback.answeredAt),
        isNull(defenceFeedback.askedAgainAt),
        isNull(defenceFeedback.closedAt)
      )
    )
    .orderBy(asc(defenceFeedback.number))

  return writing
    .map(({ id, name, code, serviceTrack }): HandedThesis => ({
      project: { id, name, code },
      serviceTrack,
      toolIds: handedOver.flatMap(({ projectId, toolId }) =>
        projectId === id ? toolId : []
      ),
      answers: answered.flatMap(({ projectId, number, answeredAt }) =>
        projectId === id && answeredAt
          ? [{ id: feedbackId(number), at: answeredAt }]
          : []
      ),
    }))
    .filter(({ toolIds, answers }) => toolIds.length + answers.length > 0)
}

// The chapters of these screens that still wait: one that an edit took back does not.
const chaptersWaiting = async (
  database: Reader,
  { project: { id }, serviceTrack }: HandedThesis,
  toolIds: readonly string[],
  readChapters = reviewedChaptersOf
) =>
  (await readChapters(database, { id, serviceTrack }, toolIds)).flatMap(
    ({ chapter, reviewed: { review, row } }) =>
      review === "waiting" && row
        ? [{ id: chapter.id, at: row.handedOverAt }]
        : []
  )

// What waits for the supervisor in each of these, the longest wait first.
export async function waitingTheses(
  database: Reader,
  handed: readonly HandedThesis[]
): Promise<WaitingThesis[]> {
  const read = await Promise.all(
    handed.map(async (thesis): Promise<WaitingThesis[]> => {
      const { project, toolIds, answers } = thesis

      const chapters =
        toolIds.length === 0
          ? []
          : await chaptersWaiting(database, thesis, toolIds)

      const times = [...chapters, ...answers].map(({ at }) => at.getTime())

      return times.length === 0
        ? []
        : [
            {
              project,
              chapters: chapters.map((each) => each.id),
              answers: answers.map((each) => each.id),
              since: new Date(Math.min(...times)),
            },
          ]
    })
  )

  return read
    .flat()
    .toSorted(
      (one, other) =>
        one.since.getTime() - other.since.getTime() ||
        one.project.code.localeCompare(other.project.code)
    )
}

async function hasWaiting(
  database: Reader,
  thesis: HandedThesis,
  readChapters: typeof reviewedChaptersOf
): Promise<boolean> {
  if (thesis.answers.length > 0) {
    return true
  }

  for (const toolId of thesis.toolIds) {
    const waiting = await chaptersWaiting(
      database,
      thesis,
      [toolId],
      readChapters
    )

    if (waiting.length > 0) {
      return true
    }
  }

  return false
}

// How many of these have something that waits. The menu asks it on every page, so it
// reads no more chapters than it must.
export const countWaitingTheses = async (
  database: Reader,
  handed: readonly HandedThesis[],
  readChapters = reviewedChaptersOf
): Promise<number> =>
  (
    await Promise.all(
      handed.map((thesis) => hasWaiting(database, thesis, readChapters))
    )
  ).filter(Boolean).length
