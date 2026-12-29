import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { storeOf, type Storages } from "@imhogen/engine/files/storage"
import type { RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNotNull } from "drizzle-orm"
import { z } from "zod"

import { files, projectEmailFiles, projectEmails } from "@/db/schema"
import {
  emailPicksSchema,
  MOST_EMAIL_PDFS,
  pickKey,
  type EmailPick,
} from "@/lib/project-emails/attachments"
import { stateNow } from "@/lib/project-emails/rules"
import type {
  DraftAttachment,
  FrozenAttachment,
} from "@/lib/project-emails/shown"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeEmails, draftOf, emailOf } from "./access"
import { attachableFor, type AttachableEntry } from "./attachable"
import {
  cannotAttach,
  createdOtherwise,
  emailNotFound,
  StaleEmailError,
  tooManyPdfs,
} from "./email-errors"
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

// Replaces the PDF picks of a draft. Every pick must be offered to this person on this
// project now, and at most 10 may be attached.
export async function saveEmailFiles({
  ctx,
  input: { projectId, emailId, picks, expectedSavedAt },
  now = new Date(),
}: {
  ctx: ActionContext
  input: {
    projectId: string
    emailId: string
    picks: EmailPick[]
    expectedSavedAt: Date
  }
  now?: Date
}): Promise<{ savedAt: Date; files: DraftAttachment[] }> {
  return changeEmails({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const draft = await draftOf(transaction, projectId, emailId)
    const parsed = emailPicksSchema.safeParse(picks)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    // Deduplicate while preserving order.
    const unique: EmailPick[] = []
    const seen = new Set<string>()

    for (const pick of parsed.data) {
      const key = pickKey(pick)

      if (!seen.has(key)) {
        seen.add(key)
        unique.push(pick)
      }
    }

    if (unique.length > MOST_EMAIL_PDFS) {
      throw tooManyPdfs()
    }

    const { byKey } = await attachableFor(
      { database: transaction, actor },
      inside
    )

    const current = await transaction
      .select()
      .from(projectEmailFiles)
      .where(eq(projectEmailFiles.emailId, draft.id))
      .orderBy(asc(projectEmailFiles.place))

    const currentKeys = current.map(pickKey)
    const nextKeys = unique.map(pickKey)

    if (
      currentKeys.length === nextKeys.length &&
      currentKeys.every((key, index) => key === nextKeys[index])
    ) {
      return {
        savedAt: draft.savedAt,
        files: await draftFilesOf(transaction, draft.id, byKey),
      }
    }

    if (draft.savedAt.getTime() !== expectedSavedAt.getTime()) {
      throw new StaleEmailError()
    }

    // Every pick must be offered now (a pick that was already on the draft and is still
    // kept when removing another missing one is also checked: only offered picks are
    // saved, or a missing pick that was already on the draft stays until removed).
    const existingMissing = new Map(
      current
        .filter((row) => !byKey.has(pickKey(row)))
        .map((row) => [pickKey(row), row.pickName])
    )

    const resolved = unique.map((pick, index) => {
      const key = pickKey(pick)
      const offered = byKey.get(key)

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

    const savedAt = new Date(
      Math.max(now.getTime(), draft.savedAt.getTime() + 1)
    )

    await transaction
      .delete(projectEmailFiles)
      .where(eq(projectEmailFiles.emailId, draft.id))

    if (resolved.length > 0) {
      await transaction.insert(projectEmailFiles).values(resolved)
    }

    await transaction
      .update(projectEmails)
      .set({ changedBy: actor, savedAt })
      .where(eq(projectEmails.id, draft.id))

    await auditEmail(inside, "updated", [
      { field: `${draft.id}.files`, says: "changed" },
    ])

    return {
      savedAt,
      files: await draftFilesOf(transaction, draft.id, byKey),
    }
  })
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

          return match ? [{ kind: row.kind, targetId: row.targetId, name: match.name }] : []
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

  return {
    fileName: row.fileName,
    content: await storeOf(storage, row.storage).read(row.key),
  }
}
