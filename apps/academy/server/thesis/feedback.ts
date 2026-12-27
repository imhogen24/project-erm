import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonValue } from "@imhogen/engine/db/schema"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq, max } from "drizzle-orm"

import { defenceFeedback, type DefenceFeedback } from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import {
  answerFeedbackFields,
  askFeedbackAgainFields,
  feedbackFields,
  feedbackId,
  feedbackMessages,
  feedbackStatus,
  ownerRoles,
  type FeedbackFields,
  type ReasonFields,
} from "@/lib/thesis-feedback"
import { projectNotFound } from "@/server/projects/project-errors"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { holdForSupervisor, holdForTeam } from "./last-phase"
import { chaptersNow } from "./left-out"
import {
  clearFeedbackAnswered,
  tellFeedbackAnswered,
  tellFeedbackAskedAgain,
  tellFeedbackClosed,
  tellLogged,
} from "./tell-thesis"
import { thesisRefused } from "./thesis-errors"

type OfPoint = { projectId: string; feedbackId: string }

// A line in the audit log about the project for each step, an update as in
// review-chapter.ts.
const auditPoint = (
  { transaction, actor, project }: InProject,
  number: number,
  before: JsonValue,
  after: JsonValue
) =>
  writeAudit(
    transaction,
    { recordId: null, projectId: project.id, actor, action: "updated" },
    [
      {
        field: `defence_feedback.${feedbackId(number)}`,
        oldValue: before,
        newValue: after,
      },
    ]
  )

// Logs what was said about the thesis. The project is locked, so two points logged at
// once get two numbers, and no number is given twice, as no point is ever deleted.
export async function logFeedback({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string } & FeedbackFields
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    await holdForSupervisor(inside)

    const { transaction, actor, project } = inside

    const needed = (
      await chaptersNow(transaction, {
        projectId,
        track: project.serviceTrack,
      })
    ).flatMap(({ toolId, leftOut }) => (leftOut === undefined ? toolId : []))

    const parsed = feedbackFields({
      chapters: needed,
      today: dayOf(now),
    }).safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { comment, saidBy, chapters, owners, targetDate } = parsed.data

    const [last] = await transaction
      .select({ number: max(defenceFeedback.number) })
      .from(defenceFeedback)
      .where(eq(defenceFeedback.projectId, projectId))

    const [point] = await transaction
      .insert(defenceFeedback)
      .values({
        projectId,
        number: (last?.number ?? 0) + 1,
        loggedBy: actor,
        loggedAt: now,
        saidBy,
        comment,
        // Each once, in the order of the lists.
        chapters: needed.filter((each) => chapters.includes(each)),
        owners: ownerRoles.filter((each) => owners.includes(each)),
        targetDate: targetDate === "" ? null : targetDate,
      })
      .returning()

    await auditPoint(inside, point!.number, null, {
      saidBy,
      comment,
      chapters: point!.chapters,
      owners: point!.owners,
      targetDate: point!.targetDate,
    })
    await tellLogged(inside, point!)
  })
}

// The point on the page, held until the transaction ends. The caller has the phase held.
// Refused once it is closed.
async function holdPoint(
  transaction: Transaction,
  { projectId, feedbackId: id }: OfPoint
): Promise<DefenceFeedback> {
  const [point] = isUuid(id)
    ? await transaction
        .select()
        .from(defenceFeedback)
        .where(
          and(
            eq(defenceFeedback.id, id),
            eq(defenceFeedback.projectId, projectId)
          )
        )
        .for("update")
    : []

  if (!point) {
    throw projectNotFound()
  }

  if (point.closedAt) {
    throw thesisRefused(feedbackMessages.closedAlready)
  }

  return point
}

const setPoint = (
  { transaction }: InProject,
  { id }: DefenceFeedback,
  values: Partial<DefenceFeedback>
) =>
  transaction
    .update(defenceFeedback)
    .set(values)
    .where(eq(defenceFeedback.id, id))

const saidIn = ({ answer, askedAgain, ...steps }: DefenceFeedback) => ({
  status: feedbackStatus(steps),
  answer,
  askedAgain,
})

// Any student says what the team changed. It closes nothing: the supervisor does.
export async function answerFeedback({
  ctx,
  input: { reason, ...of },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OfPoint & ReasonFields
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId: of.projectId }, async (inside) => {
    await holdForTeam(inside)

    const point = await holdPoint(inside.transaction, of)

    if (feedbackStatus(point) === "answered") {
      throw thesisRefused(feedbackMessages.answeredAlready)
    }

    const parsed = answerFeedbackFields.safeParse({ reason })

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason: answer } = parsed.data

    await setPoint(inside, point, {
      answer,
      answeredBy: inside.actor,
      answeredAt: now,
      askedAgain: null,
      askedAgainBy: null,
      askedAgainAt: null,
    })
    await auditPoint(inside, point.number, saidIn(point), {
      status: "answered",
      answer,
    })
    await tellFeedbackAnswered(inside, point, answer)
  })
}

// Asks the team to look again at the answer the supervisor read, which stays.
export async function askFeedbackAgain({
  ctx,
  input: { reason, answeredAt, ...of },
  now = new Date(),
}: {
  ctx: ActionContext
  // When the answer on the page was given.
  input: OfPoint & ReasonFields & { answeredAt: Date }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId: of.projectId }, async (inside) => {
    await holdForSupervisor(inside)

    const point = await holdPoint(inside.transaction, of)

    if (
      feedbackStatus(point) !== "answered" ||
      point.answeredAt?.getTime() !== answeredAt.getTime()
    ) {
      throw thesisRefused(feedbackMessages.notThisAnswer)
    }

    const parsed = askFeedbackAgainFields.safeParse({ reason })

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason: askedAgain } = parsed.data

    await setPoint(inside, point, {
      askedAgain,
      askedAgainBy: inside.actor,
      askedAgainAt: now,
    })
    await auditPoint(inside, point.number, saidIn(point), {
      status: "asked_again",
      askedAgain,
    })
    await clearFeedbackAnswered(inside.transaction, point)
    await tellFeedbackAskedAgain(inside, point, askedAgain)
  })
}

// Closes a point, answered or not: one that was logged by mistake is closed too.
export async function closeFeedback({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: OfPoint
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId: input.projectId }, async (inside) => {
    await holdForSupervisor(inside)

    const point = await holdPoint(inside.transaction, input)

    await setPoint(inside, point, { closedBy: inside.actor, closedAt: now })
    await auditPoint(inside, point.number, saidIn(point), { status: "closed" })
    await clearFeedbackAnswered(inside.transaction, point)
    await tellFeedbackClosed(inside, point)
  })
}
