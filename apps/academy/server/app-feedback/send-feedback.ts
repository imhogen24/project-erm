import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"

import { appFeedback, appFeedbackHistory, files, people } from "@/db/schema"
import {
  couldBeQuote,
  feedbackFields,
  feedbackMessages,
  isScreenshotType,
  partOfTrack,
  SCREENSHOT_BYTES,
  type FeedbackAnswers,
  type FeedbackChoices,
  type FeedbackForm,
} from "@/lib/app-feedback"
import { phaseOfRoute } from "@/lib/project-routes"
import { whatWorks } from "@/lib/website"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { feedbackChoicesOf, hasPersonAccount } from "./feedback-choices"
import { feedbackNotFound, sentTooMany, wrongAnswer } from "./feedback-errors"
import { hasSentEnough } from "./sent-today"

// What was chosen, held against what this person may choose.
function assertOffered(
  { roles }: FeedbackChoices,
  { role, projectId, groupId, part, phase }: FeedbackAnswers
) {
  const offered = roles.find((each) => each.role === role)

  if (!offered) {
    throw wrongAnswer("role", feedbackMessages.role)
  }

  const project = offered.projects.find(({ id }) => id === projectId)

  if (projectId !== null && !project) {
    throw wrongAnswer("projectId", feedbackMessages.project)
  }

  if (groupId !== null && !offered.groups.some(({ id }) => id === groupId)) {
    throw wrongAnswer("groupId", feedbackMessages.group)
  }

  if (phase === null) {
    return undefined
  }

  const found =
    project &&
    part === partOfTrack(project.track) &&
    phaseOfRoute(project.track, phase)

  if (!found) {
    throw wrongAnswer("phase", feedbackMessages.phase)
  }

  return found.workbook
}

// The screenshot is a picture this person uploaded for it, and for nothing else yet.
async function assertOwnScreenshot(
  transaction: Transaction,
  { fileId, personId }: { fileId: string; personId: string }
) {
  const [file] = await transaction
    .select({ file: files, usedBy: appFeedback.id })
    .from(files)
    .leftJoin(appFeedback, eq(appFeedback.fileId, files.id))
    .where(and(eq(files.id, fileId), eq(files.uploadedBy, personId)))

  if (
    !file ||
    file.usedBy !== null ||
    file.file.projectId !== null ||
    !isScreenshotType(file.file.contentType) ||
    file.file.size > SCREENSHOT_BYTES
  ) {
    throw wrongAnswer("fileId", feedbackMessages.file)
  }
}

// Saves what a person thinks of Academy. The same form sent twice saves one.
export async function sendFeedback({
  ctx: { database, actor },
  input: { formId, ...form },
  hasQuotes = whatWorks.publicQuotes,
  now = new Date(),
}: {
  ctx: ActionContext
  input: FeedbackForm & { formId: string }
  hasQuotes?: boolean
  now?: Date
}): Promise<{ id: string }> {
  if (!isUuid(formId) || !(await hasPersonAccount(database, actor))) {
    throw feedbackNotFound()
  }

  const parsed = feedbackFields.safeParse(form)

  return database.transaction(async (transaction) => {
    // One at a time for each person, so two tabs never pass the most of a day together.
    await transaction
      .select({ id: people.id })
      .from(people)
      .where(eq(people.id, actor))
      .for("no key update")

    const [saved] = await transaction
      .select({ id: appFeedback.id })
      .from(appFeedback)
      .where(
        and(eq(appFeedback.personId, actor), eq(appFeedback.formId, formId))
      )

    if (saved) {
      return saved
    }

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const answers = parsed.data
    const { role, projectId, groupId, part, rating, fileId } = answers
    const { worksWell, toImprove, allowsQuote } = answers

    if (await hasSentEnough(transaction, actor, now)) {
      throw sentTooMany()
    }

    const workbook = assertOffered(
      await feedbackChoicesOf(transaction, actor),
      answers
    )

    if (allowsQuote && !(hasQuotes && couldBeQuote(answers))) {
      throw wrongAnswer("allowsQuote", feedbackMessages.permission)
    }

    if (fileId !== null) {
      await assertOwnScreenshot(transaction, { fileId, personId: actor })
    }

    const [added] = await transaction
      .insert(appFeedback)
      .values({
        formId,
        personId: actor,
        role,
        projectId,
        groupId,
        part,
        workbook,
        rating,
        worksWell,
        toImprove,
        fileId,
        allowsQuote,
        sentAt: now,
      })
      .returning({ id: appFeedback.id })

    const steps = allowsQuote
      ? (["sent", "quote_allowed"] as const)
      : (["sent"] as const)

    await transaction.insert(appFeedbackHistory).values(
      steps.map((action) => ({
        feedbackId: added!.id,
        actorId: actor,
        action,
        createdAt: now,
      }))
    )

    return added!
  })
}
