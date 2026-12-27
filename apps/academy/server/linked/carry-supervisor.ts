import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq } from "drizzle-orm"

import {
  projectInvitations,
  type ProjectDetails,
  type SupervisorRequest,
} from "@/db/schema"
import type { QueuedEmail } from "@/server/email/queued-email"
import {
  addInvitation,
  assertMaySend,
  tellInvited,
} from "@/server/projects/invitation-rules"
import { supervisorOn } from "@/server/projects/project-people"
import type { InChange } from "@/server/projects/with-project"
import { askForSupervisorIn } from "@/server/supervisors/ask-for-supervisor"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { openReplacementOf } from "@/server/supervisors/replacements"
import { confirmedRequestOf } from "@/server/supervisors/request-rows"

export type CarriedSupervisor = {
  // The source's confirmed one.
  request: SupervisorRequest
  title: string
}

// The supervisor a project started from this one is asked for: its confirmed one, who
// accepted and still holds the role, matches no student, and is not being replaced.
// Otherwise nobody.
export async function supervisorToCarry(
  database: Reader,
  projectId: string
): Promise<CarriedSupervisor | undefined> {
  const request = await confirmedRequestOf(database, projectId)
  const holder = await supervisorOn(database, projectId)

  if (
    !request ||
    !holder ||
    (await openReplacementOf(database, projectId)) ||
    !(await isConfirmedSupervisor(database, { projectId, personId: holder.id }))
  ) {
    return undefined
  }

  const [invitation] = await database
    .select({ title: projectInvitations.title })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.kind, "supervisor"),
        eq(projectInvitations.status, "accepted"),
        eq(projectInvitations.email, request.supervisorEmail)
      )
    )
    .orderBy(desc(projectInvitations.answeredAt))
    .limit(1)

  // They accepted through an invitation, which has one.
  return invitation?.title ? { request, title: invitation.title } : undefined
}

type Team = Pick<
  ProjectDetails,
  "projectId" | "teamKind" | "groupId" | "groupName"
>

const isSameGroup = (one: Team, other: Team) =>
  one.teamKind === other.teamKind &&
  one.groupId === other.groupId &&
  one.groupName === other.groupName

// Invites the source's supervisor to the project that was just made from it. With the
// same kind of team and the same group, whoever confirmed them has confirmed them for
// this one too; otherwise they are asked for the normal way. Returns the emails to
// send once the change is saved.
export async function carrySupervisor(
  inside: InChange,
  { source, made, now }: { source: Team; made: Team; now: Date }
): Promise<QueuedEmail[]> {
  const { transaction, actor } = inside
  const carried = await supervisorToCarry(transaction, source.projectId)

  if (!carried) {
    return []
  }

  const { request, title } = carried

  const { emails } = await askForSupervisorIn({
    ctx: { transaction, actor },
    input: {
      projectId: made.projectId,
      teamKind: made.teamKind,
      groupId: made.groupId,
      name: request.supervisorName,
      email: request.supervisorEmail,
      phone: request.supervisorPhone ?? undefined,
    },
    now,
    keeps: isSameGroup(source, made) ? request : undefined,
  })

  await assertMaySend(transaction, actor, now)

  const invitation = await addInvitation(
    inside,
    {
      name: request.supervisorName,
      email: request.supervisorEmail,
      title,
      kind: "supervisor",
    },
    now
  )

  return [...emails, await tellInvited(inside, invitation)]
}
