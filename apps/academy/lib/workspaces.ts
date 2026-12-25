import { EngineError } from "@imhogen/engine/errors"
import { notFound } from "next/navigation"
import { cache } from "react"

import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"
import { withWorkspace } from "@/server/workspaces/with-workspace"

// The signed-in person's workspaces, in the order they joined them. Asked once
// per request.
export const listMyWorkspaces = cache(async () => {
  const session = await requireSession()

  return listWorkspacesOf({
    ctx: { database: getDatabase(), actor: session.user.id },
  })
})

export type MyWorkspaces = Awaited<ReturnType<typeof listMyWorkspaces>>

export type EnteredWorkspace = Awaited<ReturnType<typeof withWorkspace>>

// How a page under /w/<workspace id> goes through withWorkspace. Every such
// page calls it itself: it gives the page what AppFrame needs to draw the
// workspace, and answers "Page not found" to anyone who is not a member.
export async function enterWorkspace(
  workspaceId: string
): Promise<EnteredWorkspace> {
  const session = await requireSession()

  try {
    return await withWorkspace({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: { workspaceId },
    })
  } catch (error) {
    if (error instanceof EngineError && error.code === "NOT_FOUND") {
      notFound()
    }

    throw error
  }
}
