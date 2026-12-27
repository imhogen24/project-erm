import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, inArray, isNull } from "drizzle-orm"

import {
  chapterReviews,
  notifications,
  type DefenceFeedback,
} from "@/db/schema"
import { named } from "@/lib/minutes/approval"
import { feedbackPath, toolPath } from "@/lib/project-paths"
import { feedbackId } from "@/lib/thesis-feedback"
import { shownToolId } from "@/lib/tool-id"
import {
  studentsOn,
  supervisorOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import type { InChange } from "@/server/projects/with-project"

import { reviewedChaptersOf } from "./reviewed-chapters"

// The lines in the bell about the thesis. There can be many in one day, so none goes by
// email.

type Point = Pick<DefenceFeedback, "id" | "number">

const about = ({ transaction, actor, project }: InChange) => ({
  transaction,
  actor,
  projectId: project.id,
})

async function supervisorOf({
  transaction,
  project,
}: InChange): Promise<ProjectPerson[]> {
  const supervisor = await supervisorOn(transaction, project.id)

  return supervisor ? [supervisor] : []
}

const teamOf = ({ transaction, project }: InChange) =>
  studentsOn(transaction, project.id)

export async function tellHandedOver(
  by: InChange,
  toolId: string
): Promise<void> {
  await tellPeople(about(by), {
    to: await supervisorOf(by),
    kind: "chapter_handed_over",
    title: `${shownToolId(toolId)} of ${by.project.name} is ready for your review`,
    path: toolPath(by.project.id, toolId),
  })
}

export async function tellChapterApproved(
  by: InChange,
  toolId: string
): Promise<void> {
  await tellPeople(about(by), {
    to: await teamOf(by),
    kind: "chapter_approved",
    title: `${shownToolId(toolId)} is approved`,
    path: toolPath(by.project.id, toolId),
  })
}

export async function tellRevisions(
  by: InChange,
  { toolId, comment }: { toolId: string; comment: string }
): Promise<void> {
  await tellPeople(about(by), {
    to: await teamOf(by),
    kind: "chapter_revisions",
    title: `${shownToolId(toolId)} needs revisions`,
    text: comment,
    path: toolPath(by.project.id, toolId),
  })
}

export async function tellLogged(
  by: InChange,
  point: Point & Pick<DefenceFeedback, "owners" | "comment">
): Promise<void> {
  await tellPeople(about(by), {
    to: await teamOf(by),
    kind: "feedback_logged",
    title: `New feedback ${feedbackId(point.number)} for ${named(point.owners)}`,
    text: point.comment,
    path: feedbackPath(by.project.id, point.id),
  })
}

export async function tellFeedbackAnswered(
  by: InChange,
  point: Point,
  answer: string
): Promise<void> {
  await tellPeople(about(by), {
    to: await supervisorOf(by),
    kind: "feedback_answered",
    title: `${feedbackId(point.number)} of ${by.project.name} was answered`,
    text: answer,
    path: feedbackPath(by.project.id, point.id),
  })
}

export async function tellFeedbackAskedAgain(
  by: InChange,
  point: Point,
  text: string
): Promise<void> {
  await tellPeople(about(by), {
    to: await teamOf(by),
    kind: "feedback_asked_again",
    title: `Look at ${feedbackId(point.number)} again`,
    text,
    path: feedbackPath(by.project.id, point.id),
  })
}

export async function tellFeedbackClosed(
  by: InChange,
  point: Point
): Promise<void> {
  await tellPeople(about(by), {
    to: await teamOf(by),
    kind: "feedback_closed",
    title: `${feedbackId(point.number)} is closed`,
    path: feedbackPath(by.project.id, point.id),
  })
}

// Marks the lines that wait for the supervisor at these addresses read.
const settle = (
  transaction: Transaction,
  projectId: string,
  kind: "chapter_handed_over" | "feedback_answered",
  paths: string[]
) =>
  transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        eq(notifications.kind, kind),
        inArray(notifications.path, paths),
        isNull(notifications.readAt)
      )
    )

export async function clearHandedOver(
  transaction: Transaction,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<void> {
  await settle(transaction, projectId, "chapter_handed_over", [
    toolPath(projectId, toolId),
  ])
}

export async function clearFeedbackAnswered(
  transaction: Transaction,
  { projectId, id }: Pick<DefenceFeedback, "projectId" | "id">
): Promise<void> {
  await settle(transaction, projectId, "feedback_answered", [
    feedbackPath(projectId, id),
  ])
}

// Marks the lines about chapters that no longer wait read, because an edit, or an earlier
// phase that was approved again, took their hand-over back. `toolId` looks at one chapter
// alone.
export async function clearTakenBack(
  transaction: Transaction,
  project: Parameters<typeof reviewedChaptersOf>[1],
  toolId?: string
): Promise<void> {
  const waiting = await transaction
    .select({ toolId: chapterReviews.toolId })
    .from(chapterReviews)
    .where(
      and(
        eq(chapterReviews.projectId, project.id),
        toolId === undefined ? undefined : eq(chapterReviews.toolId, toolId),
        isNull(chapterReviews.decision),
        isNull(chapterReviews.replacedAt)
      )
    )

  if (waiting.length === 0) {
    return
  }

  const now = await reviewedChaptersOf(
    transaction,
    project,
    waiting.map((each) => each.toolId)
  )

  const taken = now.filter(({ reviewed }) => reviewed.review !== "waiting")

  if (taken.length > 0) {
    await settle(
      transaction,
      project.id,
      "chapter_handed_over",
      taken.map(({ chapter }) => toolPath(project.id, chapter.toolId))
    )
  }
}
