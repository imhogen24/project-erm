import type { ActionContext } from "@imhogen/engine/context"
import { setProjectStatus } from "@imhogen/engine/projects/projects"
import { and, eq } from "drizzle-orm"

import { projectInvitations, supervisorRequests } from "@/db/schema"
import { closeFields, type CloseFields } from "@/lib/project-fields"
import { projectPath } from "@/lib/project-paths"
import { withdrawChangesOnClosing } from "@/server/phases/ask-change"
import { clearSubmitted, clearWaiting } from "@/server/phases/tell-review"
import {
  endReplacement,
  openReplacementOf,
} from "@/server/supervisors/replacements"
import { lockRequest } from "@/server/supervisors/request-rows"
import { withdrawLocked } from "@/server/supervisors/withdraw-request"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { clearInvitationLines } from "./clear-invitation-lines"
import { rolesOfInvitation } from "./invitation-roles"
import { everyoneOn, logAccess } from "./project-people"
import { tellPeople } from "./tell-people"
import { changeProject } from "./with-project"

// Closes a project for good, with a reason. It stays readable, no longer counts
// against the workspace's plan, and every later change is refused. A supervisor
// request that waits, every open invitation and every change request that waits are
// withdrawn, an open replacement of the supervisor ends, and a phase in review leaves
// the supervisor's queue. Only the leader.
export async function closeProject({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: CloseFields & { projectId: string }
  now?: Date
}): Promise<void> {
  await changeProject(
    { ctx, projectId, leaderOnly: true },
    async ({ transaction, actor, project }) => {
      const parsed = closeFields.safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      const [waiting] = await transaction
        .select({ id: supervisorRequests.id })
        .from(supervisorRequests)
        .where(
          and(
            eq(supervisorRequests.projectId, projectId),
            eq(supervisorRequests.status, "waiting")
          )
        )

      if (waiting) {
        const { request } = await lockRequest(transaction, waiting.id)

        // Decided while this waited for its lock: a decided one stays.
        if (request.status === "waiting") {
          await withdrawLocked(transaction, request, { actor, now })
        }
      }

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
        await endReplacement(transaction, replacement, {
          actor,
          ending: "project_closed",
          now,
        })
      }

      // A phase in review keeps its state and waits for nobody any more.
      await clearSubmitted(transaction, { projectId })
      // Nor does an answer about data that changed, or anything of the thesis.
      await clearWaiting(
        transaction,
        [
          "phase_mark_answered",
          "chapter_handed_over",
          "feedback_answered",
          "test_plan_waiting",
        ],
        { projectId }
      )
      await withdrawChangesOnClosing(transaction, { projectId, actor, now })
      await tellPeople(
        { transaction, actor, projectId },
        {
          to: await everyoneOn(transaction, projectId),
          kind: "project_closed",
          title: `${project.name} is closed`,
          text: parsed.data.reason,
          path: projectPath(projectId),
        }
      )

      // Last: it holds the project's row against everything else, so a
      // decision on the supervisor's request under way must be over by now.
      await setProjectStatus(
        transaction,
        actor,
        projectId,
        "closed",
        parsed.data.reason
      )
    }
  )
}
