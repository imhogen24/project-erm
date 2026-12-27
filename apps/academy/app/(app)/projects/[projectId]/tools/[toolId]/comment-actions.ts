"use server"

import {
  CommentBodyMissingError,
  CommentNotFoundError,
  CommentRowGoneError,
  addComment,
  resolveComment,
} from "@imhogen/engine/comments/comments"
import type { ActionContext } from "@imhogen/engine/context"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { RecordNotFoundError } from "@imhogen/engine/records/record-errors"
import { revalidatePath } from "next/cache"
import { z } from "zod"

// The tools and the app definition, which say who may comment.
import "@/lib/tools"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"

export type CommentResult =
  { status: "done" } | { status: "error"; message: string }

const commentInput = z.object({
  recordId: z.uuid(),
  body: z.string().max(5000),
  parentId: z.uuid().optional(),
  // The row of a table it is about. The server checks that the screen has it.
  row: z.object({ field: z.string(), key: z.string() }).optional(),
})

const resolveInput = z.object({ commentId: z.uuid() })

// Runs one comment step as the signed-in person. A refusal comes back in the
// logic's own words; anything else is a fault and is thrown.
async function attempt(
  run: (ctx: ActionContext) => Promise<void>
): Promise<CommentResult> {
  const session = await requireSession()

  try {
    await run({ database: getDatabase(), actor: session.user.id })
  } catch (error) {
    if (
      error instanceof PermissionDeniedError ||
      error instanceof CommentBodyMissingError ||
      error instanceof CommentNotFoundError ||
      error instanceof CommentRowGoneError ||
      error instanceof RecordNotFoundError
    ) {
      return { status: "error", message: error.message }
    }

    throw error
  }

  revalidatePath("/projects/[projectId]/tools/[toolId]", "page")

  return { status: "done" }
}

// A comment on a screen's record or on one row of it, or a reply to one.
export async function addCommentAction(
  values: z.input<typeof commentInput>
): Promise<CommentResult> {
  const parsed = commentInput.safeParse(values)

  return parsed.success
    ? attempt(async (ctx) => {
        await addComment({ ctx, input: parsed.data })
      })
    : { status: "error", message: "Check the comment and try again." }
}

// Marks a comment, and its replies, as resolved.
export async function resolveCommentAction(
  values: z.input<typeof resolveInput>
): Promise<CommentResult> {
  const parsed = resolveInput.safeParse(values)

  return parsed.success
    ? attempt((ctx) => resolveComment({ ctx, input: parsed.data }))
    : { status: "error", message: "Reload and try again." }
}
