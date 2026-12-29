import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { asc, eq, inArray } from "drizzle-orm"

import {
  defenceFeedback,
  people,
  toolRecords,
  type ChapterReview,
} from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { phaseOfRoute, routes } from "@/lib/project-routes"
import {
  feedbackId,
  feedbackStatus,
  inFeedbackOrder,
  isUnanswered,
  ownerRoles,
} from "@/lib/thesis-feedback"
import { reviewTotals, type ReviewedChapter } from "@/lib/thesis-review"
import type {
  ChapterReviewBox,
  ShownPoint,
  ShownReview,
} from "@/lib/thesis-shown"
import type { ListedChapter } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"
import { isStudentRole } from "@/server/projects/project-people"
import {
  isActive,
  openProject,
  type OpenedProject,
} from "@/server/projects/with-project"
import { phasesOf } from "@/server/phases/read-phases"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { wrongInChapter } from "./chapter-answers"
import { acceptedDraftCount } from "./draft/read-draft-suggestions"
import { thesisIn } from "./read-thesis"
import { reviewedChaptersOf, withReviews } from "./reviewed-chapters"

const namesOf = async (database: Reader, ids: readonly (string | null)[]) => {
  const wanted = [...new Set(ids.flatMap((id) => id ?? []))]

  return new Map(
    wanted.length === 0
      ? []
      : (
          await database
            .select({ id: people.id, name: people.name })
            .from(people)
            .where(inArray(people.id, wanted))
        ).map(({ id, name }) => [id, name] as const)
  )
}

async function shownReviews(
  database: Reader,
  { project }: Pick<OpenedProject, "project">,
  reviews: readonly ReviewedChapter<ChapterReview>[]
): Promise<ShownReview[]> {
  const names = await namesOf(
    database,
    reviews.flatMap(({ row }) => (row ? [row.handedOverBy, row.decidedBy] : []))
  )

  return reviews.map(({ row, changedIn, ...reviewed }) => {
    const who = row?.decidedBy ?? row?.handedOverBy

    return {
      ...reviewed,
      by: who && names.get(who),
      at: row?.decidedAt ?? row?.handedOverAt,
      changedIn: changedIn.flatMap(
        (workbook) => phaseOfRoute(project.serviceTrack, workbook) ?? []
      ),
    }
  })
}

async function isLastPhaseOpen(
  database: Reader,
  { project }: Pick<OpenedProject, "project">
) {
  const last = routes[project.serviceTrack].phases.at(-1)!.workbook

  return (await phasesOf(database, project.id)).some(
    ({ workbook, state }) => workbook === last && state === "open"
  )
}

// What the person may do about the thesis now: the team's part, or the supervisor's.
// Both only while the last phase is open.
async function mayReview(
  database: Reader,
  actor: string,
  { project, roles }: Pick<OpenedProject, "project" | "roles">,
  isOpen: boolean
): Promise<{ hand: boolean; decide: boolean }> {
  const isNow = isActive(project) && isOpen
  const isStudent = roles.some(isStudentRole)

  return {
    hand: isNow && isStudent,
    decide:
      isNow &&
      !isStudent &&
      roles.includes("SUP") &&
      (await isConfirmedSupervisor(database, {
        projectId: project.id,
        personId: actor,
      })),
  }
}

async function pointsOf(
  database: Reader,
  projectId: string,
  now: Date
): Promise<ShownPoint[]> {
  const rows = await database
    .select()
    .from(defenceFeedback)
    .where(eq(defenceFeedback.projectId, projectId))
    .orderBy(asc(defenceFeedback.number))

  const names = await namesOf(
    database,
    rows.flatMap(({ answeredBy, askedAgainBy }) => [answeredBy, askedAgainBy])
  )

  const said = (text: string | null, by: string | null, at: Date | null) =>
    text !== null && by !== null && at !== null
      ? { text, by: names.get(by) ?? "", at }
      : undefined

  return inFeedbackOrder(
    rows.map((row): ShownPoint => {
      const status = feedbackStatus(row)

      return {
        id: row.id,
        code: feedbackId(row.number),
        number: row.number,
        status,
        loggedAt: row.loggedAt,
        comment: row.comment,
        saidBy: row.saidBy,
        chapters: row.chapters.map(shownToolId),
        owners: ownerRoles.filter((role) => row.owners.includes(role)),
        targetDate: row.targetDate ?? undefined,
        isLate:
          isUnanswered(status) &&
          row.targetDate !== null &&
          row.targetDate < dayOf(now),
        answer: said(row.answer, row.answeredBy, row.answeredAt),
        askedAgain: said(row.askedAgain, row.askedAgainBy, row.askedAgainAt),
        closedAt: row.closedAt ?? undefined,
      }
    })
  )
}

// What the page Thesis shows: every chapter with its review, the feedback and what they
// add up to, all of it at one moment. Refused as readThesis refuses.
export async function readThesisReview({
  ctx: { database, actor },
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}) {
  return database.transaction(
    async (transaction) => {
      const thesis = await thesisIn({
        ctx: { database: transaction, actor },
        input,
      })

      const { opened, standing, chapters, totals } = thesis
      const { id: projectId } = opened.project
      const reviewed = await withReviews(transaction, projectId, thesis)

      const shown = await shownReviews(
        transaction,
        opened,
        reviewed.map((each) => each.reviewed)
      )

      const feedback = await pointsOf(transaction, projectId, now)

      return {
        standing,
        chapters: chapters.map(
          (
            { toolId, id, name, number, leftOut, mustHold, ...chapter },
            index
          ): ListedChapter & { reviewed: ShownReview } => ({
            toolId,
            id,
            name,
            number,
            leftOut,
            mustHold,
            from: chapter.from,
            kind: chapter.kind,
            owners: chapter.owners,
            isStarted: chapter.isStarted,
            work: chapter.work,
            pages: chapter.pages,
            reviewed: shown[index]!,
          })
        ),
        feedback,
        totals: {
          pages: totals.pages,
          ...reviewTotals(
            shown,
            feedback.map(({ status }) => ({ isClosed: status === "closed" }))
          ),
        },
        // The day the dialog takes as the first one.
        today: dayOf(now),
        may: await mayReview(
          transaction,
          actor,
          opened,
          await isLastPhaseOpen(transaction, opened)
        ),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}

// The box Review above the sheet of a chapter. The caller has shown the chapter, so its
// phase has opened. With `shown`, the box has a hash only while the record is still the one
// the sheet under it shows, so nobody decides about answers they have not read.
export async function readChapterReview({
  ctx: { database, actor },
  input: { projectId, toolId, shown: sheet },
}: {
  ctx: ActionContext
  input: {
    projectId: string
    toolId: string
    // When the record the page shows was last saved, nothing for one that is not started.
    shown?: { updatedAt: Date | undefined }
  }
}): Promise<ChapterReviewBox | undefined> {
  return database.transaction(
    async (transaction) => {
      const opened = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const [now] = await reviewedChaptersOf(transaction, opened.project, [
        toolId,
      ])

      if (!now) {
        return undefined
      }

      const [shown] = await shownReviews(transaction, opened, [now.reviewed])

      const { recordId } = now.chapter

      const [record] = recordId
        ? await transaction
            .select()
            .from(toolRecords)
            .where(eq(toolRecords.id, recordId))
        : []

      const isShown =
        sheet === undefined ||
        sheet.updatedAt?.getTime() === record?.updatedAt.getTime()

      return {
        ...shown!,
        hash: isShown ? now.content?.hash : undefined,
        isComplete:
          record !== undefined &&
          (await wrongInChapter(transaction, record)) === 0,
        draftedSections: record
          ? await acceptedDraftCount(transaction, record.id)
          : 0,
        may: await mayReview(
          transaction,
          actor,
          opened,
          await isLastPhaseOpen(transaction, opened)
        ),
      }
    },
    { isolationLevel: "repeatable read" }
  )
}
