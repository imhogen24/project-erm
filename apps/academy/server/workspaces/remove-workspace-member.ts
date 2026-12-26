import type { TransactionContext } from "@imhogen/engine/context"
import { and, eq, ne } from "drizzle-orm"

import {
  personProjectRoles,
  projectDetails,
  workspaceLog,
  workspaceMembers,
} from "@/db/schema"

// Takes a person out of a workspace, with a log line, once they left a project
// of it. Its owner stays, and so does anyone with a role on another project in
// it. Call it in the transaction that takes their role away. Returns whether
// they were taken out.
//
// It does not check that the actor may do this: whoever calls it does.
export async function removeWorkspaceMember({
  ctx: { transaction, actor },
  input: { workspaceId, personId },
}: {
  ctx: TransactionContext
  input: { workspaceId: string; personId: string }
}): Promise<boolean> {
  const [other] = await transaction
    .select({ projectId: personProjectRoles.projectId })
    .from(personProjectRoles)
    .innerJoin(
      projectDetails,
      eq(projectDetails.projectId, personProjectRoles.projectId)
    )
    .where(
      and(
        eq(personProjectRoles.personId, personId),
        eq(projectDetails.workspaceId, workspaceId)
      )
    )
    .limit(1)

  if (other) {
    return false
  }

  const [removed] = await transaction
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.personId, personId),
        ne(workspaceMembers.role, "owner")
      )
    )
    .returning({ role: workspaceMembers.role })

  if (!removed) {
    return false
  }

  await transaction.insert(workspaceLog).values({
    workspaceId,
    actorId: actor,
    action: "member_removed",
    personId,
    oldValue: { role: removed.role },
  })

  return true
}
