import type { ActionContext } from "@imhogen/engine/context"
import { revalidatePath } from "next/cache"

import { refusalOf, type Refusal } from "@/lib/refusal"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"

// What a dialog's server action answers. With a path, the change is seen on
// another page, and the person goes on to it.
export type SaveResult =
  { status: "saved"; path?: string } | ({ status: "refused" } & Refusal)

// Runs a server action's change as the signed-in person, who comes from the
// session and never from the caller. The change itself checks what they may do.
export async function runChange(
  change: (ctx: ActionContext) => Promise<{ path: string } | void>
): Promise<SaveResult> {
  const session = await requireSession()
  let done: { path: string } | void

  try {
    done = await change({ database: getDatabase(), actor: session.user.id })
  } catch (error) {
    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (!refusal) {
      throw error
    }

    return { status: "refused", ...refusal }
  }

  // Reading the page again would show "Page not found" to someone who just left
  // the project it is about. The page they go on to is read afresh by going there:
  // a router.refresh() at the same moment stops the navigation in a built app.
  if (done) {
    return { status: "saved", path: done.path }
  }

  // The menu lists the departments and associations too, and counts what waits.
  revalidatePath("/", "layout")

  return { status: "saved" }
}
