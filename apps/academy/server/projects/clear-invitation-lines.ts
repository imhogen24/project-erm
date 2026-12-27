import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, inArray, isNull } from "drizzle-orm"

import { notifications, type ProjectInvitation } from "@/db/schema"
import { INVITATIONS_PATH } from "@/lib/project-paths"
import { accountWith } from "@/server/supervisors/request-rows"

// Marks what the invited person has not read about this invitation as read, once it
// is accepted, declined or withdrawn: it no longer waits for them.
export async function clearInvitationLines(
  transaction: Transaction,
  { projectId, email }: Pick<ProjectInvitation, "projectId" | "email">
): Promise<void> {
  const personId = await accountWith(transaction, email)

  if (!personId) {
    return
  }

  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        eq(notifications.personId, personId),
        inArray(notifications.kind, ["project_invited", "invitation_reminder"]),
        eq(notifications.path, INVITATIONS_PATH),
        isNull(notifications.readAt)
      )
    )
}
