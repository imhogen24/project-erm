import type { ActionContext } from "@imhogen/engine/context"
import { writeAudit } from "@imhogen/engine/audit"
import type { JsonValue } from "@imhogen/engine/db/schema"
import { and, eq, isNull } from "drizzle-orm"

import { chapterReviews, type ChapterReview } from "@/db/schema"
import { revisionsFields, type ReasonFields } from "@/lib/thesis-feedback"
import { chapterMessages, type SupervisorReview } from "@/lib/thesis-review"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { wrongInChapter } from "./chapter-answers"
import { holdChapter, holdForSupervisor, holdForTeam } from "./last-phase"
import type { ChapterNow } from "./reviewed-chapters"
import {
  clearHandedOver,
  tellChapterApproved,
  tellHandedOver,
  tellRevisions,
} from "./tell-thesis"
import { thesisRefused } from "./thesis-errors"

type OfChapter = { projectId: string; toolId: string }

// A line in the audit log about the project for each step. The database's actions are
// shared with the ERM and have none for a review, so each is an update.
const auditChapter = (
  { transaction, actor, project }: InProject,
  toolId: string,
  before: SupervisorReview | undefined,
  after: Record<string, JsonValue>
) =>
  writeAudit(
    transaction,
    { recordId: null, projectId: project.id, actor, action: "updated" },
    [
      {
        field: `thesis_chapter.${toolId}`,
        oldValue: { review: before ?? null },
        newValue: after,
      },
    ]
  )

// The hand-over of a chapter that nobody decided counts no more.
const replaceWaiting = (
  { transaction, project }: InProject,
  toolId: string,
  now: Date
) =>
  transaction
    .update(chapterReviews)
    .set({ replacedAt: now })
    .where(
      and(
        eq(chapterReviews.projectId, project.id),
        eq(chapterReviews.toolId, toolId),
        isNull(chapterReviews.decision),
        isNull(chapterReviews.replacedAt)
      )
    )

const nextNumber = (handOvers: readonly ChapterReview[]) =>
  (handOvers.at(-1)?.number ?? 0) + 1

// A student hands a chapter over for the content it has now. Nothing is locked: an edit
// takes the hand-over back.
export async function handOverChapter({
  ctx,
  input: { projectId, toolId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OfChapter
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    await holdForTeam(inside)

    const { transaction, actor } = inside

    const { content, reviewed, handOvers, records } = await holdChapter(
      inside,
      toolId
    )

    const record = records.find((each) => each.toolId === toolId)

    if (!content || !record) {
      throw thesisRefused(chapterMessages.notStarted)
    }

    if (reviewed.review === "waiting") {
      throw thesisRefused(chapterMessages.waitingAlready)
    }

    if (reviewed.review === "approved") {
      throw thesisRefused(chapterMessages.approvedAlready)
    }

    const wrong = await wrongInChapter(transaction, record)

    if (wrong > 0) {
      throw thesisRefused(chapterMessages.unfinished(wrong))
    }

    await replaceWaiting(inside, toolId, now)
    await transaction.insert(chapterReviews).values({
      projectId,
      toolId,
      number: nextNumber(handOvers),
      contentHash: content.hash,
      sources: content.sources,
      handedOverBy: actor,
      handedOverAt: now,
    })
    await auditChapter(inside, toolId, reviewed.review, { review: "waiting" })
    await clearHandedOver(transaction, { projectId, toolId })
    await tellHandedOver(inside, toolId)
  })
}

type Decision = OfChapter & {
  // What the page showed: the content's hash and where its review stood. Nobody decides
  // a chapter, or over another decision, that they did not see.
  hash: string
  seen: SupervisorReview
}

// The chapter the supervisor has in front of them, held, with the row that counts.
async function toDecide(
  inside: InProject,
  { toolId, hash, seen }: Decision
): Promise<ChapterNow & { row: ChapterReview }> {
  await holdForSupervisor(inside)

  const chapter = await holdChapter(inside, toolId)
  const { content, reviewed } = chapter

  if (content?.hash !== hash) {
    throw thesisRefused(chapterMessages.changedMeanwhile)
  }

  if (reviewed.review !== seen) {
    throw thesisRefused(chapterMessages.decidedAlready)
  }

  if (reviewed.status !== "ready" || !reviewed.row) {
    throw thesisRefused(chapterMessages.notReady)
  }

  return { ...chapter, row: reviewed.row }
}

const decide = (
  { transaction, actor }: InProject,
  { id }: ChapterReview,
  decision: Pick<ChapterReview, "decision"> &
    Partial<Pick<ChapterReview, "comment">>,
  now: Date
) =>
  transaction
    .update(chapterReviews)
    .set({ ...decision, decidedBy: actor, decidedAt: now })
    .where(eq(chapterReviews.id, id))

export async function approveChapter({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision
  now?: Date
}): Promise<void> {
  const { projectId, toolId } = input

  await changeProject({ ctx, projectId }, async (inside) => {
    const { reviewed, row } = await toDecide(inside, input)

    if (reviewed.review === "approved") {
      throw thesisRefused(chapterMessages.approvedAlready)
    }

    await decide(inside, row, { decision: "approved" }, now)
    await auditChapter(inside, toolId, reviewed.review, { review: "approved" })
    await clearHandedOver(inside.transaction, { projectId, toolId })
    await tellChapterApproved(inside, toolId)
  })
}

// Asks for revisions of a chapter that waits, or of one that was approved, which keeps
// its approval as it was and gets a new row.
export async function askForRevisions({
  ctx,
  input: { reason, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision & ReasonFields
  now?: Date
}): Promise<void> {
  const { projectId, toolId } = input

  await changeProject({ ctx, projectId }, async (inside) => {
    const { reviewed, row, handOvers } = await toDecide(inside, input)
    const parsed = revisionsFields.safeParse({ reason })

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { transaction, actor } = inside
    const { reason: comment } = parsed.data

    if (reviewed.review === "waiting") {
      await decide(inside, row, { decision: "revisions", comment }, now)
    } else {
      await replaceWaiting(inside, toolId, now)
      await transaction.insert(chapterReviews).values({
        projectId,
        toolId,
        number: nextNumber(handOvers),
        contentHash: row.contentHash,
        sources: row.sources,
        handedOverBy: row.handedOverBy,
        handedOverAt: row.handedOverAt,
        decision: "revisions",
        comment,
        decidedBy: actor,
        decidedAt: now,
      })
    }

    await auditChapter(inside, toolId, reviewed.review, {
      review: "revisions",
      comment,
    })
    await clearHandedOver(transaction, { projectId, toolId })
    await tellRevisions(inside, { toolId, comment })
  })
}
