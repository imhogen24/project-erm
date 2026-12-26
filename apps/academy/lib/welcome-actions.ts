"use server"

import type { AccountDetails } from "@/lib/account-details"
import { refusalOf, type Refusal } from "@/lib/refusal"
import { requireSession } from "@/lib/session"
import { workspacePath } from "@/lib/workspace-path"
import { setUpAccount } from "@/server/accounts/set-up-account"
import { getDatabase } from "@/server/database"

export type SetUpResult =
  // Where to go now: the new workspace, or / for someone with none.
  | { status: "made"; path: string }
  | { status: "invalid"; errors: Refusal["errors"] }
  | { status: "failed" }

// The person comes from the session, never from the caller.
export async function setUpAccountAction(
  input: AccountDetails
): Promise<SetUpResult> {
  const session = await requireSession()

  try {
    const workspace = await setUpAccount({
      ctx: { database: getDatabase(), actor: session.user.id },
      input,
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

    console.error("Setting up an account failed", error)

    return { status: "failed" }
  }
}
