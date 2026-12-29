import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { calendarsOf } from "@/server/projects/calendar-rows"
import { agreeCalendar } from "@/server/projects/change-calendar"
import { listMyInvitations } from "@/server/projects/my-invitations"

import { asPerson, proposeFor, withDatabase, type Person } from "./data"

// The supervisor accepts a project just started and its calendar is agreed, so its first
// phase is open. Gives its ID to read, such as IGA-2026-030.
export async function agreeNewCalendar(
  projectId: string,
  leader: Person,
  supervisor: Person
): Promise<string> {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, supervisor)
    const [invitation] = await listMyInvitations(ctx)

    await acceptInvitation({ ctx, input: { invitationId: invitation!.id } })
  })
  await proposeFor(projectId, leader, "AC-PR-B")

  return withDatabase(async (database) => {
    const { open } = await calendarsOf(database, projectId)

    await agreeCalendar({
      ctx: asPerson(database, supervisor),
      input: {
        projectId,
        seen: { calendarId: open!.id, revision: open!.revision },
      },
    })

    const [project] = await database
      .select({ requestId: projects.requestId })
      .from(projects)
      .where(eq(projects.id, projectId))

    return project!.requestId
  })
}
