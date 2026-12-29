import type { ActionContext } from "@imhogen/engine/context"
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm"

import {
  people,
  projectEmailFiles,
  projectEmails,
  type ProjectEmail,
} from "@/db/schema"
import {
  isInTime,
  stateNow,
  type EmailValues,
} from "@/lib/project-emails/rules"
import type {
  DraftEmail,
  EmailLine,
  EmailList,
  FrozenEmail,
} from "@/lib/project-emails/shown"
import { openProject } from "@/server/projects/with-project"

import {
  emailOf,
  factsOf,
  hasEmailsPage,
  mayOnEmails,
  readsDrafts,
} from "./access"
import { attachableFor } from "./attachable"
import { emailNotFound } from "./email-errors"
import { draftFilesOf, frozenFilesOf } from "./files"
import { confirmedSupervisorOn } from "./send-email"

// What the pages of the official emails show, and nothing more: whoever may not read the
// addresses is never sent them.

export async function listEmails({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<EmailList> {
  const { database } = ctx
  const opened = await openProject({ ctx, input: { projectId } })

  if (!(await hasEmailsPage(ctx, opened))) {
    throw emailNotFound()
  }

  const linesOf = async (isSent: boolean): Promise<EmailLine[]> => {
    const at = isSent
      ? sql`${projectEmails.sentAt}`
      : sql`coalesce(${projectEmails.lastTriedAt}, ${projectEmails.savedAt})`

    const rows = await database
      .select({ email: projectEmails, changedBy: people.name })
      .from(projectEmails)
      .innerJoin(people, eq(people.id, projectEmails.changedBy))
      .where(
        and(
          eq(projectEmails.projectId, projectId),
          (isSent ? eq : ne)(projectEmails.state, "sent")
        )
      )
      .orderBy(desc(at), desc(projectEmails.id))

    const ids = rows.map(({ email }) => email.id)

    const counts =
      ids.length === 0
        ? []
        : await database
            .select({
              emailId: projectEmailFiles.emailId,
              total: count(),
            })
            .from(projectEmailFiles)
            .where(inArray(projectEmailFiles.emailId, ids))
            .groupBy(projectEmailFiles.emailId)

    const countById = new Map(counts.map(({ emailId, total }) => [emailId, total]))

    return rows.map(({ email, changedBy }) => ({
      id: email.id,
      subject: email.sentSubject ?? email.subject,
      recipientName: email.recipientName,
      organisation: email.organisation,
      pdfCount: countById.get(email.id) ?? 0,
      by: email.senderName ?? changedBy,
      at: email.sentAt ?? email.lastTriedAt ?? email.savedAt,
      state: stateNow(email, now),
    }))
  }

  return {
    ...((await readsDrafts(ctx, opened)) && { drafts: await linesOf(false) }),
    sent: await linesOf(true),
    mayWrite: (await mayOnEmails(ctx, opened)).write,
  }
}

const valuesOf = (email: ProjectEmail): EmailValues => ({
  recipientName: email.recipientName,
  organisation: email.organisation,
  recipientEmail: email.recipientEmail,
  copiesTo: email.copiesTo,
  subject: email.subject,
  message: email.message,
})

export async function readEmail({
  ctx,
  input: { projectId, emailId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string }
  now?: Date
}): Promise<DraftEmail | FrozenEmail> {
  const { database } = ctx
  const opened = await openProject({ ctx, input: { projectId } })
  const email = await emailOf(database, projectId, emailId)
  const seesAll = await readsDrafts(ctx, opened)

  if (email.state !== "sent" && !seesAll) {
    throw emailNotFound()
  }

  const may = await mayOnEmails(ctx, opened)
  const state = stateNow(email, now)

  if (state === "draft") {
    const [{ groups, byKey }, facts, supervisor] = await Promise.all([
      attachableFor(ctx, opened),
      factsOf(database, opened),
      confirmedSupervisorOn(database, projectId),
    ])

    return {
      kind: "draft",
      id: email.id,
      savedAt: email.savedAt.toISOString(),
      values: valuesOf(email),
      facts,
      hasSupervisor: supervisor !== undefined,
      files: await draftFilesOf(database, email.id, byKey),
      attachable: may.write ? groups : [],
      may,
    }
  }

  return {
    kind: "frozen",
    id: email.id,
    state,
    recipientName: email.recipientName,
    organisation: email.organisation,
    subject: email.sentSubject!,
    message: email.sentMessage!,
    senderLine: email.senderLine!,
    sentBy: email.senderName!,
    sentAt: email.sentAt,
    files: await frozenFilesOf(database, email.id),
    ...(seesAll && {
      recipientEmail: email.recipientEmail,
      copies: email.sentCopies!,
      replyTo: email.replyTo!,
      replyLine: email.replyLine!,
    }),
    mayTryAgain: may.send && state === "not_sent" && isInTime(email, now),
    mayCopy: may.write && (state === "sent" || state === "not_sent"),
  }
}
