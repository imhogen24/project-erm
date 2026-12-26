"use server"

import { z } from "zod"

import { accountDetails, type AccountDetails } from "@/lib/account-details"
import { requireSession } from "@/lib/session"
import { workspacePath } from "@/lib/workspace-path"
import { setUpAccount } from "@/server/accounts/set-up-account"
import { getDatabase } from "@/server/database"

export type SetUpResult =
  // Where to go now: the new workspace.
  | { status: "made"; path: string }
  // The first thing wrong with each field.
  | {
      status: "invalid"
      errors: Partial<Record<keyof AccountDetails, string[]>>
    }
  | { status: "failed" }

// The person comes from the session, never from the caller.
export async function setUpAccountAction(
  input: AccountDetails
): Promise<SetUpResult> {
  const session = await requireSession()
  const parsed = accountDetails.safeParse(input)

  if (!parsed.success) {
    return {
      status: "invalid",
      errors: z.flattenError(parsed.error).fieldErrors,
    }
  }

  try {
    const workspace = await setUpAccount({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: parsed.data,
    })

    return {
      status: "made",
      path: workspace ? workspacePath(workspace.id) : "/",
    }
  } catch (error) {
    console.error("Setting up an account failed", error)

    return { status: "failed" }
  }
}
