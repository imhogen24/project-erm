import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { projectEmails } from "@/db/schema"
import {
  emailFieldNames,
  emailValues,
  newEmailFields,
  templateOf,
  type EmailValues,
} from "@/lib/project-emails/rules"
import { emailTemplates } from "@/lib/project-emails/templates"
import type { InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeEmails, draftOf } from "./access"
import { createdOtherwise, StaleEmailError } from "./email-errors"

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

// Saves a draft as it is typed. It can be incomplete. A save over an older copy than the
// last one is refused, unless it holds the same: then the answer to the first was lost.
// When something was typed since, the page sends what it had tried to save as well, and
// the last copy is this person's own when it is one of those.
export async function saveEmail({
  ctx,
  input: { projectId, emailId, values, expectedSavedAt, unanswered = [] },
  now = new Date(),
}: {
  ctx: ActionContext
  input: {
    projectId: string
    emailId: string
    values: EmailValues
    // When the copy it was typed over was saved.
    expectedSavedAt: Date
    // What the page sent since then, and never heard back about.
    unanswered?: readonly EmailValues[]
  }
  now?: Date
}): Promise<{ savedAt: Date }> {
  return changeEmails({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const draft = await draftOf(transaction, projectId, emailId)
    const parsed = emailValues.safeParse(values)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const changed = emailFieldNames.filter(
      (field) => parsed.data[field] !== draft[field]
    )

    if (changed.length === 0) {
      return { savedAt: draft.savedAt }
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

    // Always later than the last save, so a save made over it can be told apart.
    const savedAt = new Date(
      Math.max(now.getTime(), draft.savedAt.getTime() + 1)
    )

    await transaction
      .update(projectEmails)
      .set({ ...parsed.data, changedBy: actor, savedAt })
      .where(eq(projectEmails.id, draft.id))
    await auditEmail(
      inside,
      "updated",
      changed.map((field) => ({
        field: `${draft.id}.${field}`,
        says: "changed",
      }))
    )

    return { savedAt }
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
