import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { eq } from "drizzle-orm"

import { projectInvitations } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import {
  coSupervisorInvite,
  observerInvite,
  studentInvite,
  supervisorInvite,
  type CoSupervisorInvite,
  type ObserverInvite,
  type StudentInvite,
  type SupervisorInvite,
} from "@/lib/invitation-fields"
import { auditClient } from "@/server/clients/audit-client"
import { sendQueued } from "@/server/email/queued-email"
import { askForSupervisorIn } from "@/server/supervisors/ask-for-supervisor"
import { invitedStudentsOf } from "@/server/supervisors/invited-students"
import { isStudent } from "@/server/supervisors/is-student"
import { openReplacementOf } from "@/server/supervisors/replacements"
import { isAStudent } from "@/server/supervisors/supervisor-errors"
import { withdrawRequestIn } from "@/server/supervisors/withdraw-request"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { clearInvitationLines } from "./clear-invitation-lines"
import {
  addInvitation,
  assertMaySend,
  assertNotOnProject,
  assertRoomForStudent,
  lockPending,
  startOfDay,
  takesMentors,
  tellInvited,
} from "./invitation-rules"
import { rolesOfInvitation } from "./invitation-roles"
import {
  invitationClosed,
  isTheSupervisor,
  sentToday,
  supervisorIsFixed,
  wrongField,
} from "./project-errors"
import { logAccess } from "./project-people"
import { requestOn } from "./project-setup"
import { changeProject, type InProject } from "./with-project"

type Invite<Fields> = {
  ctx: ActionContext
  input: Fields & { projectId: string }
  now?: Date
}

// Invites a student with one or more roles. Only the leader, and only while the
// plan has room for one more.
export async function inviteStudent({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: Invite<StudentInvite>): Promise<void> {
  const email = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const parsed = studentInvite.safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      const { transaction, actor, details } = inside
      const request = await requestOn(transaction, projectId)

      if (
        request &&
        request.status !== "refused" &&
        inboxOf(request.supervisorEmail) === inboxOf(parsed.data.email)
      ) {
        throw isTheSupervisor()
      }

      await assertNotOnProject(transaction, projectId, parsed.data.email)
      await assertRoomForStudent(transaction, details)
      await assertMaySend(transaction, actor, now)

      return tellInvited(
        inside,
        await addInvitation(inside, { ...parsed.data, kind: "student" }, now)
      )
    }
  )

  await sendQueued(ctx, [email])
}

// Invites someone who only reads the project: an observer, or for a student
// association's project one of its mentors. Only the leader.
export async function inviteObserver({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: Invite<ObserverInvite>): Promise<void> {
  const email = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const parsed = observerInvite.safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      const { transaction, actor, details } = inside

      if (parsed.data.kind === "mentor" && !takesMentors(details)) {
        throw wrongField("kind", "Choose the kind.")
      }

      await assertNotOnProject(transaction, projectId, parsed.data.email)
      await assertMaySend(transaction, actor, now)

      return tellInvited(inside, await addInvitation(inside, parsed.data, now))
    }
  )

  await sendQueued(ctx, [email])
}

// Invites one more supervisor, who reads, comments and helps with minutes but decides
// nothing, so nobody confirms them. Only the leader, while the plan includes several
// supervisors. No student ever supervises, this way neither.
export async function inviteCoSupervisor({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: Invite<CoSupervisorInvite>): Promise<void> {
  const email = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const { transaction, actor, details } = inside

      await assertPlanIncludes(
        transaction,
        details.workspaceId,
        "severalSupervisors"
      )

      const parsed = coSupervisorInvite.safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      // Also refused as someone on the project, but this says why.
      if (
        await isStudent(transaction, {
          email: parsed.data.email,
          invitedStudents: await invitedStudentsOf(transaction, projectId),
        })
      ) {
        throw isAStudent()
      }

      await assertNotOnProject(transaction, projectId, parsed.data.email)
      await assertMaySend(transaction, actor, now)

      return tellInvited(
        inside,
        await addInvitation(
          inside,
          { ...parsed.data, kind: "co_supervisor" },
          now
        )
      )
    }
  )

  await sendQueued(ctx, [email])
}

// Whether the leader may still change the supervisor. Once the project was
// ready the first phase is open, and replacing them belongs to the contact or
// IMHOGEN, who also choose the next one while a replacement is open
// (server/supervisors/replace-supervisor.ts). With nobody asked and no
// replacement, the leader can invite someone.
export function maySetSupervisor(
  firstReadyAt: Date | null,
  request: { status: string } | undefined,
  isReplacing: boolean
): boolean {
  return (
    !isReplacing &&
    (firstReadyAt === null ||
      request === undefined ||
      request.status === "refused")
  )
}

async function assertMaySetSupervisor({
  transaction,
  project,
  details,
}: InProject) {
  const request = await requestOn(transaction, project.id)

  const isReplacing =
    (await openReplacementOf(transaction, project.id)) !== undefined

  if (!maySetSupervisor(details.firstReadyAt, request, isReplacing)) {
    throw supervisorIsFixed()
  }

  return request
}

// Invites the supervisor, in place of the one before, and asks for them to be
// confirmed. The two are saved together or not at all, and the emails go out
// after. Only the leader.
export async function inviteSupervisor({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: Invite<SupervisorInvite>): Promise<void> {
  const emails = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const { transaction, actor, details } = inside

      await assertMaySetSupervisor(inside)

      const parsed = supervisorInvite.safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      const { name, email, phone, title } = parsed.data

      // Also refused as someone on the project, but this says why.
      if (
        await isStudent(transaction, {
          email,
          phone,
          invitedStudents: await invitedStudentsOf(transaction, projectId),
        })
      ) {
        throw isAStudent()
      }

      await assertNotOnProject(transaction, projectId, email)

      const asked = await askForSupervisorIn({
        ctx: { transaction, actor },
        input: {
          projectId,
          teamKind: details.teamKind,
          groupId: details.groupId,
          name,
          email,
          phone,
        },
        now,
      })

      await assertMaySend(transaction, actor, now)

      const invitation = await addInvitation(
        inside,
        { name, email, title, kind: "supervisor" },
        now
      )

      return [...asked.emails, await tellInvited(inside, invitation)]
    }
  )

  await sendQueued(ctx, emails)
}

// Ends the supervisor's request, and with it their invitation and their role.
// Only the leader, and only until the project was first ready.
export async function withdrawSupervisor({
  ctx,
  input: { projectId },
  now = new Date(),
}: Invite<object>): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, async (inside) => {
    const request = await assertMaySetSupervisor(inside)

    if (!request || request.status === "refused") {
      throw invitationClosed()
    }

    await withdrawRequestIn(inside, { requestId: request.id, now })
  })
}

async function lockOwn(
  { transaction, project }: InProject,
  invitationId: string
) {
  const invitation = isUuid(invitationId)
    ? await lockPending(transaction, invitationId)
    : undefined

  if (invitation?.projectId !== project.id) {
    throw invitationClosed()
  }

  return invitation!
}

type OneInvitation = {
  ctx: ActionContext
  input: { projectId: string; invitationId: string }
  now?: Date
}

// Sends an open invitation's email again, once a day. Only the leader.
export async function sendAgain({
  ctx,
  input: { projectId, invitationId },
  now = new Date(),
}: OneInvitation): Promise<void> {
  const email = await changeProject(
    { ctx, projectId, leaderOnly: true },
    async (inside) => {
      const { transaction, actor, details } = inside
      const invitation = await lockOwn(inside, invitationId)

      // Once the plan ended it cannot be accepted, so nobody is asked again.
      if (invitation.kind === "co_supervisor") {
        await assertPlanIncludes(
          transaction,
          details.workspaceId,
          "severalSupervisors"
        )
      }

      if (invitation.kind === "client") {
        await assertPlanIncludes(
          transaction,
          details.workspaceId,
          "clientPortal"
        )
      }

      if (invitation.lastSentAt >= startOfDay(now)) {
        throw sentToday()
      }

      await assertMaySend(transaction, actor, now)

      const [sent] = await transaction
        .update(projectInvitations)
        .set({ lastSentBy: actor, lastSentAt: now })
        .where(eq(projectInvitations.id, invitation.id))
        .returning()

      return tellInvited(inside, sent!)
    }
  )

  await sendQueued(ctx, [email])
}

// Ends an open invitation of a student or an observer. The supervisor's ends
// with their request (withdrawSupervisor). Only the leader.
export async function withdrawInvitation({
  ctx,
  input: { projectId, invitationId },
  now = new Date(),
}: OneInvitation): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, async (inside) => {
    const { transaction, actor } = inside
    const invitation = await lockOwn(inside, invitationId)

    if (invitation.kind === "supervisor") {
      throw invitationClosed()
    }

    await transaction
      .update(projectInvitations)
      .set({ status: "withdrawn", answeredBy: actor, answeredAt: now })
      .where(eq(projectInvitations.id, invitation.id))
    await logAccess(transaction, {
      actor,
      action: "invite_withdrawn",
      email: invitation.email,
      projectId,
      roles: rolesOfInvitation(invitation),
    })

    if (invitation.kind === "client") {
      await auditClient(
        { transaction, actor, projectId },
        {
          step: "withdrawn",
          invitationId: invitation.id,
          email: invitation.email,
        }
      )
    }

    await clearInvitationLines(transaction, invitation)
  })
}
