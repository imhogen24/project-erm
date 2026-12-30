import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import {
  FileNotFoundError,
  storeOf,
  type Storages,
} from "@imhogen/engine/files/storage"
import type { RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNotNull } from "drizzle-orm"
import { z } from "zod"

import { files, projectEmailFiles, projectEmails } from "@/db/schema"
import { MOST_EMAIL_PDFS, pickKey } from "@/lib/project-emails/attachments"
import { stateNow } from "@/lib/project-emails/rules"
import type {
  DraftAttachment,
  FrozenAttachment,
} from "@/lib/project-emails/shown"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeEmails, emailOf } from "./access"
import { attachableFor, type AttachableEntry } from "./attachable"
import { createdOtherwise, emailNotFound } from "./email-errors"
import { emailStorage } from "./email-storage"
import { readEmail } from "./read-emails"
import { auditEmail } from "./write-email"

// Resolves a draft's stored picks against what is currently offered in the project.
export async function draftFilesOf(
  database: Reader,
  emailId: string,
  byKey: ReadonlyMap<string, AttachableEntry>
): Promise<DraftAttachment[]> {
  const rows = await database
    .select()
    .from(projectEmailFiles)
    .where(eq(projectEmailFiles.emailId, emailId))
    .orderBy(asc(projectEmailFiles.place))

  return rows.map((row) => {
    const offered = byKey.get(pickKey(row))

    if (offered) {
      return {
        kind: row.kind,
        targetId: row.targetId,
        name: offered.name,
        from: offered.from,
        state: offered.state,
        href: offered.href,
        isMissing: false,
      }
    }

    return {
      kind: row.kind,
      targetId: row.targetId,
      name: row.pickName,
      from: "-",
      state: "No longer in the project",
      isMissing: true,
    }
  })
}

// The stored PDFs of a sent, sending or not-sent email, in their order.
export async function frozenFilesOf(
  database: Reader,
  emailId: string
): Promise<FrozenAttachment[]> {
  const rows = await database
    .select({
      place: projectEmailFiles.place,
      fileName: projectEmailFiles.fileName,
    })
    .from(projectEmailFiles)
    .where(
      and(
        eq(projectEmailFiles.emailId, emailId),
        isNotNull(projectEmailFiles.fileName),
        isNotNull(projectEmailFiles.fileId)
      )
    )
    .orderBy(asc(projectEmailFiles.place))

  return rows.map(({ place, fileName }) => ({
    place,
    fileName: fileName!,
  }))
}

// Copies a sent or not-sent email into a new draft: same recipient, organisation, email,
// copies, typed subject and message with markers, and whichever of its PDF picks are still
// offered. Pressing the button twice makes one draft (`dialogId`).
export async function copyEmail({
  ctx,
  input: { projectId, emailId, dialogId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string; dialogId: string }
  now?: Date
}): Promise<{ id: string }> {
  return changeEmails({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const parsedId = z.uuid().safeParse(dialogId)

    if (!parsedId.success) {
      throw invalidInput(parsedId.error)
    }

    const source = await emailOf(transaction, projectId, emailId)
    const state = stateNow(source, now)

    if (state !== "sent" && state !== "not_sent") {
      throw emailNotFound()
    }

    const [added] = await transaction
      .insert(projectEmails)
      .values({
        projectId,
        template: source.template,
        recipientName: source.recipientName,
        organisation: source.organisation,
        recipientEmail: source.recipientEmail,
        copiesTo: source.copiesTo,
        subject: source.subject,
        message: source.message,
        dialogId: parsedId.data,
        createdBy: actor,
        createdAt: now,
        changedBy: actor,
        savedAt: now,
      })
      .onConflictDoNothing({ target: projectEmails.dialogId })
      .returning({ id: projectEmails.id })

    if (!added) {
      const [made] = await transaction
        .select()
        .from(projectEmails)
        .where(eq(projectEmails.dialogId, parsedId.data))

      if (made?.projectId !== projectId || made.createdBy !== actor) {
        throw createdOtherwise()
      }

      return { id: made.id }
    }

    const sourceFiles = await transaction
      .select()
      .from(projectEmailFiles)
      .where(eq(projectEmailFiles.emailId, source.id))
      .orderBy(asc(projectEmailFiles.place))

    if (sourceFiles.length > 0) {
      const { byKey } = await attachableFor(
        { database: transaction, actor },
        inside
      )

      const offered = sourceFiles
        .flatMap((row) => {
          const match = byKey.get(pickKey(row))

          return match
            ? [{ kind: row.kind, targetId: row.targetId, name: match.name }]
            : []
        })
        .slice(0, MOST_EMAIL_PDFS)

      if (offered.length > 0) {
        await transaction.insert(projectEmailFiles).values(
          offered.map((pick, index) => ({
            emailId: added.id,
            place: index + 1,
            kind: pick.kind,
            targetId: pick.targetId,
            pickName: pick.name,
          }))
        )
      }
    }

    await auditEmail(inside, "created", [
      { field: added.id, says: "copied" },
    ])

    return added
  })
}

// Opens one stored PDF of a sent, sending or not-sent email. Checks access through
// readEmail, the same function as the page. Every refusal is Page not found.
export async function readEmailFile({
  ctx,
  input: { emailId, place },
  storage = emailStorage(),
}: {
  ctx: ActionContext
  input: { emailId: string; place: string }
  storage?: Storages
}): Promise<RecordPdf> {
  if (!isUuid(emailId) || !/^(?:[1-9]|10)$/.test(place)) {
    throw emailNotFound()
  }

  const placeNumber = Number(place)

  const [email] = await ctx.database
    .select({ projectId: projectEmails.projectId })
    .from(projectEmails)
    .where(eq(projectEmails.id, emailId))

  if (!email) {
    throw emailNotFound()
  }

  const shown = await readEmail({
    ctx,
    input: { projectId: email.projectId, emailId },
  })

  if (shown.kind !== "frozen") {
    throw emailNotFound()
  }

  const [row] = await ctx.database
    .select({
      fileName: projectEmailFiles.fileName,
      storage: files.storage,
      key: files.key,
    })
    .from(projectEmailFiles)
    .innerJoin(files, eq(files.id, projectEmailFiles.fileId))
    .where(
      and(
        eq(projectEmailFiles.emailId, emailId),
        eq(projectEmailFiles.place, placeNumber)
      )
    )

  if (!row?.fileName) {
    throw emailNotFound()
  }

  try {
    return {
      fileName: row.fileName,
      content: await storeOf(storage, row.storage).read(row.key),
    }
  } catch (error) {
    if (error instanceof FileNotFoundError) {
      throw emailNotFound()
    }

    throw error
  }
}
