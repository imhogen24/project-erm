import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, count, desc, eq, inArray, sql } from "drizzle-orm"

import {
  people,
  projectDetails,
  projectInvitations,
  projects,
} from "@/db/schema"
import type { InvitationKind } from "@/lib/invitation-fields"
import { routeName } from "@/lib/project-routes"

import { personOf } from "./project-people"

// The open invitations of the actor's own confirmed email.
export const waitingFor = (actor: string, kinds?: readonly InvitationKind[]) =>
  and(
    eq(people.id, actor),
    eq(people.emailVerified, true),
    eq(projectInvitations.status, "pending"),
    kinds && inArray(projectInvitations.kind, [...kinds])
  )

export const theirs = sql`lower(${people.email}) = ${projectInvitations.email}`

export type WaitingInvitation = {
  id: string
  project: { title: string; code: string; route: string }
  invitedBy: string
  kind: InvitationKind
}

// The invitations that wait for the actor, the newest first. Nobody sees
// another person's.
export async function listMyInvitations({
  database,
  actor,
}: ActionContext): Promise<WaitingInvitation[]> {
  const rows = await database
    .select({
      invitation: projectInvitations,
      project: projects,
      details: projectDetails,
    })
    .from(projectInvitations)
    .innerJoin(people, theirs)
    .innerJoin(projects, eq(projects.id, projectInvitations.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(waitingFor(actor))
    .orderBy(desc(projectInvitations.invitedAt), desc(projectInvitations.id))

  return Promise.all(
    rows.map(async ({ invitation, project, details }) => ({
      id: invitation.id,
      project: {
        title: project.name,
        code: project.requestId,
        route: routeName(details),
      },
      invitedBy: (await personOf(database, invitation.invitedBy)).name,
      kind: invitation.kind,
    }))
  )
}

// How many wait for the actor. With `kinds`, only those invited as that.
export async function countInvitations(
  database: Reader,
  actor: string,
  kinds?: readonly InvitationKind[]
): Promise<number> {
  const [found] = await database
    .select({ waiting: count() })
    .from(projectInvitations)
    .innerJoin(people, theirs)
    .where(waitingFor(actor, kinds))

  return found!.waiting
}
