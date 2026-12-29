"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import type { EmailPick } from "@/lib/project-emails/attachments"
import {
  emailMessages,
  emailLabels,
  emailFieldNames,
  type EmailValues,
} from "@/lib/project-emails/rules"
import type { DraftAttachment } from "@/lib/project-emails/shown"
import { emailPath, emailsPath } from "@/lib/project-paths"
import { myContext } from "@/lib/projects"
import { refusalOf } from "@/lib/refusal"
import { runChange, type SaveResult } from "@/lib/run-change"
import {
  NoDraftEmailError,
  StaleEmailError,
} from "@/server/project-emails/email-errors"
import { copyEmail, saveEmailFiles } from "@/server/project-emails/files"
import {
  sendProjectEmail,
  tryEmailAgain,
} from "@/server/project-emails/send-email"
import {
  createEmail,
  deleteEmail,
  saveEmail,
} from "@/server/project-emails/write-email"

export async function createEmailAction(
  projectId: string,
  dialogId: string,
  input: { template: string }
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { id } = await createEmail({
      ctx,
      input: { projectId, dialogId, template: input.template },
    })

    return { path: emailPath(projectId, id) }
  })
}

export type SavedEmail =
  | { status: "done"; savedAt: string }
  // Somebody else saved it, or sent it, in between. The page is out of date.
  | { status: "outdated"; message: string }
  | { status: "error"; message: string }

const savedAtText = z.iso.datetime()

export async function saveEmailAction({
  projectId,
  emailId,
  values,
  expectedSavedAt,
}: {
  projectId: string
  emailId: string
  values: EmailValues
  expectedSavedAt: string
}): Promise<SavedEmail> {
  const ctx = await myContext()
  const expected = savedAtText.safeParse(expectedSavedAt)

  if (!expected.success) {
    return { status: "outdated", message: emailMessages.changed }
  }

  try {
    const { savedAt } = await saveEmail({
      ctx,
      input: {
        projectId,
        emailId,
        values,
        expectedSavedAt: new Date(expected.data),
      },
    })

    // So the browser's Back never opens the draft on an older copy.
    revalidatePath(emailPath(projectId, emailId))

    return { status: "done", savedAt: savedAt.toISOString() }
  } catch (error) {
    if (
      error instanceof StaleEmailError ||
      error instanceof NoDraftEmailError
    ) {
      return { status: "outdated", message: error.message }
    }

    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (!refusal) {
      throw error
    }

    const wrong = emailFieldNames.flatMap((field) =>
      refusal.errors[field]?.[0]
        ? `${emailLabels[field]}: ${refusal.errors[field][0]}`
        : []
    )

    return {
      status: "error",
      message: refusal.message ?? wrong.join(" "),
    }
  }
}

// The page then shows what became of it: Sent, or Not sent with Try again.
export async function sendEmailAction(
  projectId: string,
  emailId: string,
  expectedSavedAt: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await sendProjectEmail({
      ctx,
      input: {
        projectId,
        emailId,
        expectedSavedAt: new Date(expectedSavedAt),
      },
    })
  })
}

// The page looks the same after a try that failed, so the answer says it.
export async function tryEmailAgainAction(
  projectId: string,
  emailId: string
): Promise<SaveResult> {
  let isSent = false

  const result = await runChange(async (ctx) => {
    isSent =
      (await tryEmailAgain({ ctx, input: { projectId, emailId } })) === "sent"
  })

  return result.status === "saved" && !isSent
    ? { status: "refused", message: emailMessages.notSentAgain, errors: {} }
    : result
}

export async function deleteEmailAction(
  projectId: string,
  emailId: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await deleteEmail({ ctx, input: { projectId, emailId } })

    return { path: emailsPath(projectId) }
  })
}

export type SavedEmailFiles =
  | { status: "done"; savedAt: string; files: DraftAttachment[] }
  | { status: "outdated"; message: string }
  | { status: "error"; message: string }

export async function saveEmailFilesAction({
  projectId,
  emailId,
  picks,
  expectedSavedAt,
}: {
  projectId: string
  emailId: string
  picks: EmailPick[]
  expectedSavedAt: string
}): Promise<SavedEmailFiles> {
  const ctx = await myContext()
  const expected = savedAtText.safeParse(expectedSavedAt)

  if (!expected.success) {
    return { status: "outdated", message: emailMessages.changed }
  }

  try {
    const { savedAt, files } = await saveEmailFiles({
      ctx,
      input: {
        projectId,
        emailId,
        picks,
        expectedSavedAt: new Date(expected.data),
      },
    })

    revalidatePath(emailPath(projectId, emailId))

    return { status: "done", savedAt: savedAt.toISOString(), files }
  } catch (error) {
    if (
      error instanceof StaleEmailError ||
      error instanceof NoDraftEmailError
    ) {
      return { status: "outdated", message: error.message }
    }

    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (!refusal) {
      throw error
    }

    return {
      status: "error",
      message: refusal.message ?? "Could not save the attached PDFs.",
    }
  }
}

export async function copyEmailAction(
  projectId: string,
  emailId: string,
  dialogId: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { id } = await copyEmail({
      ctx,
      input: { projectId, emailId, dialogId },
    })

    return { path: emailPath(projectId, id) }
  })
}
