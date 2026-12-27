import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm"

import {
  chapterReviews,
  defenceFeedback,
  projectPhases,
  projects,
} from "@/db/schema"
import { isLastWorkbook, phaseOfRoute } from "@/lib/project-routes"
import { feedbackId } from "@/lib/thesis-feedback"
import type { WaitingThesis } from "@/lib/thesis-shown"

import { reviewedChaptersOf } from "./reviewed-chapters"

// The theses of these projects in which a chapter or an answer waits for the
// supervisor, the longest wait first, each project once: only of projects under way,
// while their last phase is open. A hand-over that an edit took back waits no more.
export async function waitingTheses(
  database: Reader,
  projectIds: string[]
): Promise<WaitingThesis[]> {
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

  const found: WaitingThesis[] = []

  for (const { id, name, code, serviceTrack } of writing) {
    const toolIds = handedOver.flatMap(({ projectId, toolId }) =>
      projectId === id ? toolId : []
    )

    const chapters =
      toolIds.length === 0
        ? []
        : (
            await reviewedChaptersOf(database, { id, serviceTrack }, toolIds)
          ).flatMap(({ chapter, reviewed: { review, row } }) =>
            review === "waiting" && row
              ? [{ id: chapter.id, at: row.handedOverAt }]
              : []
          )

    const answers = answered.flatMap(({ projectId, number, answeredAt }) =>
      projectId === id && answeredAt
        ? [{ id: feedbackId(number), at: answeredAt }]
        : []
    )

    const times = [...chapters, ...answers].map(({ at }) => at.getTime())

    if (times.length > 0) {
      found.push({
        project: { id, name, code },
        chapters: chapters.map((each) => each.id),
        answers: answers.map((each) => each.id),
        since: new Date(Math.min(...times)),
      })
    }
  }

  return found.toSorted(
    (one, other) =>
      one.since.getTime() - other.since.getTime() ||
      one.project.code.localeCompare(other.project.code)
  )
}
