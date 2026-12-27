import type { Transaction } from "@imhogen/engine/audit"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, eq, inArray, isNull } from "drizzle-orm"

import {
  notifications,
  personProjectRoles,
  projectInvitations,
  projects,
} from "@/db/schema"
import { unproposeCalendar } from "@/server/projects/calendar-rows"
import { clearInvitationLines } from "@/server/projects/clear-invitation-lines"
import { emailsOf, logAccess } from "@/server/projects/project-people"

// Marks what these people have not read about a project as read: its pages are
// closed to them now.
async function clearBell(
  transaction: Transaction,
  { projectId, personIds }: { projectId: string; personIds: string[] }
) {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        inArray(notifications.personId, personIds),
        isNull(notifications.readAt)
      )
    )
}

// Ends the place of a project's supervisor, once their request is refused or
// withdrawn: their role is taken away and they are told, an invitation that
// waits for them is withdrawn, and a proposed calendar is a draft again. An
// agreed calendar stays. Only changeRequest calls it.
export async function endSupervisorsPlace(
  transaction: Transaction,
  { projectId, actor, now }: { projectId: string; actor: string; now: Date }
): Promise<void> {
  const removed = await transaction
    .delete(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        eq(personProjectRoles.role, "SUP")
      )
    )
    .returning({ personId: personProjectRoles.personId })

  const [project] = await transaction
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const personIds = removed.map(({ personId }) => personId)

  for (const { id, email } of await emailsOf(transaction, personIds)) {
    await logAccess(transaction, {
      actor,
      action: "roles_removed",
      personId: id,
      email,
      projectId,
      roles: ["SUP"],
    })
  }

  await clearBell(transaction, { projectId, personIds })
  await notify(transaction, {
    personIds: personIds.filter((personId) => personId !== actor),
    kind: "supervision_ended",
    title: `You no longer supervise ${project!.name}`,
    projectId,
    // The project is closed to them now.
    path: "/",
  })

  const withdrawn = await transaction
    .update(projectInvitations)
    .set({ status: "withdrawn", answeredBy: actor, answeredAt: now })
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.kind, "supervisor"),
        eq(projectInvitations.status, "pending")
      )
    )
    .returning({ email: projectInvitations.email })

  for (const { email } of withdrawn) {
    await logAccess(transaction, {
      actor,
      action: "invite_withdrawn",
      email,
      projectId,
      roles: ["SUP"],
    })
    await clearInvitationLines(transaction, { projectId, email })
  }

  await unproposeCalendar(transaction, { projectId, actor })
}
