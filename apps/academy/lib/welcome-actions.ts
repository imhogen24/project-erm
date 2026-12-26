"use server"

import type { ActionContext } from "@imhogen/engine/context"

import type { Workspace } from "@/db/schema"
import type { AccountDetails, WorkspaceDetails } from "@/lib/account-details"
import { refusalOf, type Refusal } from "@/lib/refusal"
import { requireSession } from "@/lib/session"
import { workspacePath } from "@/lib/workspace-path"
import { createFirstWorkspace } from "@/server/accounts/create-first-workspace"
import { setUpAccount } from "@/server/accounts/set-up-account"
import { getDatabase } from "@/server/database"

export type SetUpResult =
  // Where to go now: the new workspace, or / for someone with none.
  | { status: "made"; path: string }
  | { status: "invalid"; errors: Refusal["errors"] }
  | { status: "failed" }

// The person comes from the session, never from the caller.
async function make(
  run: (ctx: ActionContext) => Promise<Workspace | undefined>
): Promise<SetUpResult> {
  const session = await requireSession()

  try {
    const workspace = await run({
      database: getDatabase(),
      actor: session.user.id,
    })

    return {
      status: "made",
      path: workspace ? workspacePath(workspace.id) : "/",
    }
  } catch (error) {
    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (refusal && !refusal.message) {
      return { status: "invalid", errors: refusal.errors }
    }

    console.error("Making an account or a workspace failed", error)

    return { status: "failed" }
  }
}

export async function setUpAccountAction(
  input: AccountDetails
): Promise<SetUpResult> {
  return make((ctx) => setUpAccount({ ctx, input }))
}

export async function createWorkspaceAction(
  input: WorkspaceDetails
): Promise<SetUpResult> {
  return make((ctx) => createFirstWorkspace({ ctx, input }))
}
