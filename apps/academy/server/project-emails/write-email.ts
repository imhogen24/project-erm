import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"

import { projectEmailFiles, projectEmails } from "@/db/schema"
import {
  emailPicksSchema,
  MOST_EMAIL_PDFS,
  pickKey,
  type EmailPick,
} from "@/lib/project-emails/attachments"
import {
  emailFieldNames,
  emailValues,
  newEmailFields,
  templateOf,
  type EmailValues,
} from "@/lib/project-emails/rules"
import type { DraftAttachment } from "@/lib/project-emails/shown"
import { emailTemplates } from "@/lib/project-emails/templates"
import type { InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeEmails, draftOf } from "./access"
import { attachableFor } from "./attachable"
import {
  cannotAttach,
  createdOtherwise,
  StaleEmailError,
  tooManyPdfs,
} from "./email-errors"
import { draftFilesOf } from "./files"

type Audited = Pick<InProject, "transaction" | "actor" | "project">

// A line of the audit log says what happened to an email and which fields changed, and
// never what is in it.
export const auditEmail = (
  { transaction, actor, project }: Audited,
  action: "created" | "updated" | "transitioned",
  lines: { field: string; says: string }[]
) =>
  writeAudit(
    transaction,
    { recordId: null, projectId: project.id, actor, action },
    lines.map(({ field, says }) => ({
      field: `emails.${field}`,
      oldValue: null,
      newValue: says,
    }))
  )

// Makes a draft with the text of a template. Sent twice by one dialog, even at the same
// moment, it makes one and answers with it both times.
export async function createEmail({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; dialogId: string; template: string }
  now?: Date
}): Promise<{ id: string }> {
  return changeEmails({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside

    const parsed = newEmailFields
      .extend({ dialogId: z.uuid() })
      .safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { dialogId } = parsed.data
    const template = templateOf(parsed.data.template)!
    const { subject, message } = emailTemplates[template]

    const [added] = await transaction
      .insert(projectEmails)
      .values({
        projectId,
        template,
        subject,
        message,
        dialogId,
        createdBy: actor,
        createdAt: now,
        changedBy: actor,
        savedAt: now,
      })
      .onConflictDoNothing({ target: projectEmails.dialogId })
      .returning({ id: projectEmails.id })

    if (added) {
      await auditEmail(inside, "created", [
        { field: added.id, says: "created" },
      ])

      return added
    }

    const [made] = await transaction
      .select()
      .from(projectEmails)
      .where(eq(projectEmails.dialogId, dialogId))

    // After a lost connection somebody may pick another template and press Create again.
    if (
      made?.projectId !== projectId ||
      made.createdBy !== actor ||
      made.template !== template
    ) {
      throw createdOtherwise()
    }

    return { id: made.id }
  })
}

// Saves a whole draft (both its text fields and its attached PDF picks) in one atomic
// transaction. It can be incomplete. A save over an older copy than the last one is
// refused, unless text AND picks hold the same: then the answer to the first was lost.
// When something was typed since, the page sends the texts it had tried to save as well,
// and the last copy is this person's own when its text is one of those.
export async function saveEmail({
  ctx,
  input: {
    projectId,
    emailId,
    values,
    picks,
    expectedSavedAt,
    unanswered = [],
  },
  now = new Date(),
}: {
  ctx: ActionContext
  input: {
    projectId: string
    emailId: string
    values: EmailValues
    // Every attached PDF. The whole draft is saved, so an empty list removes them all.
    picks: EmailPick[]
    // When the copy it was typed or picked over was saved.
    expectedSavedAt: Date
    // What the page sent since then, and never heard back about.
    unanswered?: readonly EmailValues[]
  }
  now?: Date
}): Promise<{ savedAt: Date; files: DraftAttachment[] }> {
  return changeEmails({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const draft = await draftOf(transaction, projectId, emailId)
    const parsedValues = emailValues.safeParse(values)

    if (!parsedValues.success) {
      throw invalidInput(parsedValues.error)
    }

    const parsedPicks = emailPicksSchema.safeParse(picks)

    if (!parsedPicks.success) {
      throw invalidInput(parsedPicks.error)
    }

    // Deduplicate picks while preserving order.
    const uniquePicks: EmailPick[] = []
    const seen = new Set<string>()

    for (const pick of parsedPicks.data) {
      const key = pickKey(pick)

      if (!seen.has(key)) {
        seen.add(key)
        uniquePicks.push(pick)
      }
    }

    if (uniquePicks.length > MOST_EMAIL_PDFS) {
      throw tooManyPdfs()
    }

    const currentFiles = await transaction
      .select()
      .from(projectEmailFiles)
      .where(eq(projectEmailFiles.emailId, draft.id))
      .orderBy(asc(projectEmailFiles.place))

    const changedFields = emailFieldNames.filter(
      (field) => parsedValues.data[field] !== draft[field]
    )

    const currentKeys = currentFiles.map(pickKey)
    const nextKeys = uniquePicks.map(pickKey)

    const picksChanged =
      currentKeys.length !== nextKeys.length ||
      currentKeys.some((key, index) => key !== nextKeys[index])

    // Only query attachable items when needed (picks exist or changed).
    const loadAttachable = () =>
      attachableFor({ database: transaction, actor }, inside)

    if (changedFields.length === 0 && !picksChanged) {
      const files =
        currentFiles.length === 0
          ? []
          : await draftFilesOf(
              transaction,
              draft.id,
              (await loadAttachable()).byKey
            )

      return { savedAt: draft.savedAt, files }
    }

    const isOwnCopy =
      draft.changedBy === actor &&
      unanswered.some((sent) => {
        const tried = emailValues.safeParse(sent)

        return (
          tried.success &&
          emailFieldNames.every((field) => tried.data[field] === draft[field])
        )
      })

    if (draft.savedAt.getTime() !== expectedSavedAt.getTime() && !isOwnCopy) {
      throw new StaleEmailError()
    }

    const byKey =
      picksChanged || currentFiles.length > 0
        ? (await loadAttachable()).byKey
        : undefined

    if (picksChanged) {
      const existingMissing = new Map(
        currentFiles
          .filter((row) => !byKey!.has(pickKey(row)))
          .map((row) => [pickKey(row), row.pickName])
      )

      const resolved = uniquePicks.map((pick, index) => {
        const key = pickKey(pick)
        const offered = byKey!.get(key)

        if (offered) {
          return {
            emailId: draft.id,
            place: index + 1,
            kind: pick.kind,
            targetId: pick.targetId,
            pickName: offered.name,
          }
        }

        const keptMissing = existingMissing.get(key)

        if (keptMissing !== undefined) {
          return {
            emailId: draft.id,
            place: index + 1,
            kind: pick.kind,
            targetId: pick.targetId,
            pickName: keptMissing,
          }
        }

        throw cannotAttach()
      })

      await transaction
        .delete(projectEmailFiles)
        .where(eq(projectEmailFiles.emailId, draft.id))

      if (resolved.length > 0) {
        await transaction.insert(projectEmailFiles).values(resolved)
      }
    }

    // Always later than the last save, so a save made over it can be told apart.
    const savedAt = new Date(
      Math.max(now.getTime(), draft.savedAt.getTime() + 1)
    )

    await transaction
      .update(projectEmails)
      .set({
        ...parsedValues.data,
        changedBy: actor,
        savedAt,
      })
      .where(eq(projectEmails.id, draft.id))

    await auditEmail(inside, "updated", [
      ...changedFields.map((field) => ({
        field: `${draft.id}.${field}`,
        says: "changed",
      })),
      ...(picksChanged
        ? [{ field: `${draft.id}.files`, says: "changed" }]
        : []),
    ])

    const files =
      uniquePicks.length === 0
        ? []
        : await draftFilesOf(transaction, draft.id, byKey!)

    return { savedAt, files }
  })
}

export async function deleteEmail({
  ctx,
  input: { projectId, emailId },
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string }
}): Promise<void> {
  await changeEmails({ ctx, projectId, needsPlan: false }, async (inside) => {
    const { id } = await draftOf(inside.transaction, projectId, emailId)

    await inside.transaction
      .delete(projectEmails)
      .where(eq(projectEmails.id, id))
    await auditEmail(inside, "updated", [{ field: id, says: "deleted" }])
  })
}
