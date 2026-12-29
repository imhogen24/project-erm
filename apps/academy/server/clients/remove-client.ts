import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq, isNull } from "drizzle-orm"

import { projectClients } from "@/db/schema"
import { SHARED_PATH } from "@/lib/project-paths"
import { projectNotFound } from "@/server/projects/project-errors"
import { personOf } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import { changeProject } from "@/server/projects/with-project"

import { auditClient } from "./audit-client"

// Removes a client from a project. Only the leader; works on active, closed and
// finished projects, and after the plan ended. The row stays in the database
// with who removed it and when, and the person can be invited again.
export async function removeClient({
  ctx,
  input: { projectId, personId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; personId: string }
  now?: Date
}): Promise<void> {
  if (!isUuid(personId)) {
    throw projectNotFound()
  }

  await changeProject(
    { ctx, projectId, leaderOnly: true, allows: () => true },
    async ({ transaction, actor, project }) => {
      const [removed] = await transaction
        .update(projectClients)
        .set({ removedBy: actor, removedAt: now })
        .where(
          and(
            eq(projectClients.projectId, projectId),
            eq(projectClients.personId, personId),
            isNull(projectClients.removedAt)
          )
        )
        .returning()

      if (!removed) {
        throw projectNotFound()
      }

      const person = await personOf(transaction, personId)

      await auditClient(
        { transaction, actor, projectId },
        { step: "removed", personId, email: person.email }
      )
      await tellPeople(
        { transaction, actor, projectId },
        {
          to: [person],
          kind: "roles_changed",
          title: `You can no longer read ${project.name}`,
          path: SHARED_PATH,
        }
      )
    }
  )
}
