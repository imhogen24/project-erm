import type { ActionContext } from "@imhogen/engine/context"
import { revalidatePath } from "next/cache"

import { refusalOf, type Refusal } from "@/lib/refusal"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"

// What a dialog's server action answers.
export type SaveResult = { status: "saved" } | ({ status: "refused" } & Refusal)

// Runs a server action's change as the signed-in person, who comes from the
// session and never from the caller. The change itself checks what they may do.
export async function runChange(
  change: (ctx: ActionContext) => Promise<void>
): Promise<SaveResult> {
  const session = await requireSession()

  try {
    await change({ database: getDatabase(), actor: session.user.id })
  } catch (error) {
    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (!refusal) {
      throw error
    }

    return { status: "refused", ...refusal }
  }

  // The menu lists the departments and associations too, and counts what waits.
  revalidatePath("/", "layout")

  return { status: "saved" }
}
