import type { Transaction } from "@imhogen/engine/audit"
import { and, eq } from "drizzle-orm"

import { projectInvitations } from "@/db/schema"
import type { ReplacementEnding } from "@/db/supervisor-lists"
import {
  endReplacement,
  openReplacementOf,
} from "@/server/supervisors/replacements"

import { clearInvitationLines } from "./clear-invitation-lines"
import { rolesOfInvitation } from "./invitation-roles"
import { logAccess } from "./project-people"

// Ends everything that still waits on a project when it closes or receives its
// final approval: withdraws every pending invitation (and marks its bell lines
// read) and ends an open supervisor replacement. The caller holds the project.
export async function endWaitingOnProject(
  transaction: Transaction,
  {
    projectId,
    actor,
    ending,
    now,
  }: {
    projectId: string
    actor: string
    ending: Extract<ReplacementEnding, "project_closed" | "project_finished">
    now: Date
  }
): Promise<void> {
  const withdrawn = await transaction
    .update(projectInvitations)
    .set({ status: "withdrawn", answeredBy: actor, answeredAt: now })
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.status, "pending")
      )
    )
    .returning()

  for (const invitation of withdrawn) {
    await logAccess(transaction, {
      actor,
      action: "invite_withdrawn",
      email: invitation.email,
      projectId,
      roles: rolesOfInvitation(invitation),
    })
    await clearInvitationLines(transaction, invitation)
  }

  const replacement = await openReplacementOf(transaction, projectId)

  if (replacement) {
    await endReplacement(transaction, replacement, { actor, ending, now })
  }
}
