"use server"

import { revalidatePath } from "next/cache"

import {
  setItemStatusAction,
  type PickResult,
} from "@/lib/final-minutes-actions"
import { runChange, type SaveResult } from "@/lib/run-change"
import { settleMention } from "@/server/inbox/settle-mention"

// Done on a mention. The person comes from the session, and `commentId` is the comment
// the page showed.
export async function settleMentionAction(
  commentId: string
): Promise<SaveResult> {
  const result = await runChange((ctx) =>
    settleMention({ ctx, input: { commentId } })
  )

  // Without words of its own, so the button says that it was not saved.
  return result.status === "saved" ? result : { status: "refused", errors: {} }
}

// The status of a task, as the minutes change it. The number in the menu is read again
// too. After a refusal nothing is, so its message stays.
export async function setTaskStatusAction(
  input: Parameters<typeof setItemStatusAction>[0]
): Promise<PickResult> {
  const result = await setItemStatusAction(input)

  if (result.status === "saved") {
    revalidatePath("/", "layout")
  }

  return result
}
