"use server"

import { z } from "zod"

import { requireSession } from "@/lib/session"
import { env } from "@/env"
import { getDatabase } from "@/server/database"
import { InvalidInviteInputError, createInvite } from "@/server/invites/invites"
import { TeamRuleError } from "@/server/staff/team-rules"
import { PermissionDeniedError } from "@imhogen/engine/permissions"

const input = z.object({
  email: z.string(),
  name: z.string(),
  // No project gives the roles as qualifications, on every project.
  projectId: z.uuid().nullable(),
  roles: z.array(z.string()),
})

type InviteValues = z.infer<typeof input>

export type InviteResult =
  | { status: "invited"; link: string }
  | { status: "added"; email: string }
  | { status: "error"; message: string }

// Typed for callers, but checked again here: an action can be called by anyone.
export async function createInviteAction(
  values: InviteValues
): Promise<InviteResult> {
  const session = await requireSession()
  const parsed = input.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  try {
    const created = await createInvite(
      getDatabase(),
      session.user.id,
      parsed.data,
      { baseURL: env.BETTER_AUTH_URL }
    )

    if (created.status === "added") {
      return { status: "added", email: parsed.data.email.trim().toLowerCase() }
    }

    return { status: "invited", link: created.link }
  } catch (error) {
    if (
      error instanceof PermissionDeniedError ||
      error instanceof InvalidInviteInputError ||
      error instanceof TeamRuleError
    ) {
      return { status: "error", message: error.message }
    }

    throw error
  }
}
