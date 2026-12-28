"use server"

import type { ActionContext } from "@imhogen/engine/context"

import type { Workspace } from "@/db/schema"
import type { AccountDetails, WorkspaceDetails } from "@/lib/account-details"
import { paidPlanFrom, planPath } from "@/lib/plan-page"
import { INVITATIONS_PATH } from "@/lib/project-paths"
import { refusalOf, type Refusal } from "@/lib/refusal"
import { requireSession } from "@/lib/session"
import { workspacePath } from "@/lib/workspace-path"
import { createFirstWorkspace } from "@/server/accounts/create-first-workspace"
import { setUpAccount } from "@/server/accounts/set-up-account"
import { getDatabase } from "@/server/database"
import { isSold } from "@/server/plans/may-buy"
import { countInvitations } from "@/server/projects/my-invitations"

export type SetUpResult =
  // Where to go now: Invitations when one waits, else the new workspace, or /
  // for someone with none. A student who chose a plan goes to its page Plan.
  | { status: "made"; path: string }
  | { status: "invalid"; errors: Refusal["errors"] }
  | { status: "failed" }

// The person comes from the session, never from the caller.
async function make(
  run: (ctx: ActionContext) => Promise<Workspace | undefined>,
  // Where to go in the new workspace.
  pathOf = ({ id }: Workspace) => workspacePath(id)
): Promise<SetUpResult> {
  const session = await requireSession()

  try {
    const workspace = await run({
      database: getDatabase(),
      actor: session.user.id,
    })

    return { status: "made", path: workspace ? pathOf(workspace) : "/" }
  } catch (error) {
    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (refusal && !refusal.message) {
      return { status: "invalid", errors: refusal.errors }
    }

    console.error("Making an account or a workspace failed", error)

    return { status: "failed" }
  }
}

// `plan` is what a student chose beside their details. It is not saved: the workspace
// starts on Academy Free, and a paid plan that can be bought opens its dialog on the page
// Plan, where the student buys it. Somebody who was invited goes to Invitations instead.
export async function setUpAccountAction(
  input: AccountDetails,
  plan?: string
): Promise<SetUpResult> {
  const buy = paidPlanFrom(plan)

  const result = await make(
    (ctx) => setUpAccount({ ctx, input }),
    ({ id }) =>
      buy && input.persona === "student" && isSold(buy)
        ? planPath(id, { buy })
        : workspacePath(id)
  )

  if (result.status !== "made") {
    return result
  }

  const session = await requireSession()
  const waiting = await countInvitations(getDatabase(), session.user.id)

  return waiting > 0 ? { status: "made", path: INVITATIONS_PATH } : result
}

export async function createWorkspaceAction(
  input: WorkspaceDetails
): Promise<SetUpResult> {
  return make((ctx) => createFirstWorkspace({ ctx, input }))
}
