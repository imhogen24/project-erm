import type { ActionContext } from "@imhogen/engine/context"

import { clientInvite, type ClientInvite } from "@/lib/invitation-fields"
import { sendQueued } from "@/server/email/queued-email"
import {
  addInvitation,
  assertMaySend,
  assertNotOnProject,
  tellInvited,
} from "@/server/projects/invitation-rules"
import { changeProject } from "@/server/projects/with-project"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { auditClient } from "./audit-client"

// Invites an outside client who reads only the approved work of the project.
// Only the leader, on an active project, while the plan in force includes the
// client portal.
export async function inviteClient({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: ClientInvite & { projectId: string }
  now?: Date
}): Promise<void> {
  const email = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const { transaction, actor, details } = inside

      await assertPlanIncludes(transaction, details.workspaceId, "clientPortal")

      const parsed = clientInvite.safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      await assertNotOnProject(transaction, projectId, parsed.data.email)
      await assertMaySend(transaction, actor, now)

      const invitation = await addInvitation(
        inside,
        { ...parsed.data, kind: "client" },
        now
      )

      await auditClient(
        { transaction, actor, projectId },
        { step: "invited", invitationId: invitation.id, email: invitation.email }
      )

      return tellInvited(inside, invitation)
    }
  )

  await sendQueued(ctx, [email])
}
