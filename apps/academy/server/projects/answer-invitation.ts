import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Transaction } from "@imhogen/engine/audit"
import { and, eq } from "drizzle-orm"

import {
  people,
  personProfiles,
  personProjectRoles,
  projectClients,
  projectDetails,
  projectInvitations,
  projects,
  type ProjectInvitation,
} from "@/db/schema"
import { teamPath } from "@/lib/project-paths"
import { isSetUp } from "@/server/accounts/is-set-up"
import { auditClient } from "@/server/clients/audit-client"
import { isActiveClient } from "@/server/clients/open-as-client"
import { askNewcomer } from "@/server/closing-fee/ask-shares"
import { askNewMember } from "@/server/plans/ask-new-member"
import { linkTo, sendQueued } from "@/server/email/queued-email"
import { supervisorDeclined } from "@/server/email/templates/supervisor-declined"
import { recheckSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { invitedStudentsOf } from "@/server/supervisors/invited-students"
import { isStudent } from "@/server/supervisors/is-student"
import { phaseWaits } from "@/server/supervisors/phase-waits"
import {
  chooseAgain,
  completeReplacement,
  openReplacementOf,
} from "@/server/supervisors/replacements"
import { lockRequest } from "@/server/supervisors/request-rows"
import { isAStudent } from "@/server/supervisors/supervisor-errors"
import { tellMoved } from "@/server/supervisors/tell-follow-ups"
import {
  tellAccepted,
  tellDeclined,
} from "@/server/supervisors/tell-replacement"
import { withdrawLocked } from "@/server/supervisors/withdraw-request"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"

import { clearInvitationLines } from "./clear-invitation-lines"
import { assertRoomForStudent, lockPending } from "./invitation-rules"
import { rolesOfInvitation } from "./invitation-roles"
import { theirs, waitingFor } from "./my-invitations"
import {
  invitationClosed,
  isALecturer,
  onProjectAlready,
  projectNotActive,
} from "./project-errors"
import { leaderOf, logAccess, personOf } from "./project-people"
import { requestOn } from "./project-setup"
import { emailAbout, tellPeople } from "./tell-people"
import { isActive, lockProject, type Project } from "./with-project"

type Answering = {
  transaction: Transaction
  actor: string
  project: Project
  invitation: ProjectInvitation
  now: Date
}

// Why the actor cannot answer an invitation that does not wait for them: the final
// approval withdrew it, or it is simply no longer open. Only their own says the first.
async function whyClosed(
  transaction: Transaction,
  { actor, invitationId }: { actor: string; invitationId: string }
) {
  const [finished] = isUuid(invitationId)
    ? await transaction
        .select({ status: projects.status })
        .from(projectInvitations)
        .innerJoin(people, theirs)
        .innerJoin(projects, eq(projects.id, projectInvitations.projectId))
        .where(
          and(
            eq(projectInvitations.id, invitationId),
            eq(projectInvitations.status, "withdrawn"),
            eq(projects.status, "completed"),
            eq(people.id, actor),
            eq(people.emailVerified, true)
          )
        )
    : []

  return finished ? projectNotActive(finished) : invitationClosed()
}

// Finds the actor's own open invitation and holds it, with its project before
// it. Someone else's is as one that is no longer open.
async function lockMine(
  transaction: Transaction,
  {
    actor,
    invitationId,
    now,
  }: { actor: string; invitationId: string; now: Date }
): Promise<Answering> {
  const [mine] = isUuid(invitationId)
    ? await transaction
        .select({
          projectId: projectInvitations.projectId,
          kind: projectInvitations.kind,
        })
        .from(projectInvitations)
        .innerJoin(people, theirs)
        .where(and(waitingFor(actor), eq(projectInvitations.id, invitationId)))
    : []

  if (!mine) {
    throw await whyClosed(transaction, { actor, invitationId })
  }

  await lockProject(transaction, mine.projectId)

  const [project] = await transaction
    .select()
    .from(projects)
    .where(eq(projects.id, mine.projectId))

  // The supervisor's request comes before their invitation in the order of the
  // locks: whoever ends the request ends the invitation after it.
  const request =
    mine.kind === "supervisor"
      ? await requestOn(transaction, mine.projectId)
      : undefined

  if (request) {
    await lockRequest(transaction, request.id)
  }

  const invitation = await lockPending(transaction, invitationId)

  if (!invitation) {
    throw await whyClosed(transaction, { actor, invitationId })
  }

  if (!isActive(project!)) {
    throw projectNotActive(project!)
  }

  return { transaction, actor, project: project!, invitation, now }
}

async function answer(
  { transaction, actor, invitation, now }: Answering,
  status: "accepted" | "declined"
) {
  await transaction
    .update(projectInvitations)
    .set({ status, answeredBy: actor, answeredAt: now })
    .where(eq(projectInvitations.id, invitation.id))
  await clearInvitationLines(transaction, invitation)
}

// A person is on a project in one way only.
async function assertHoldsNothing({ transaction, actor, project }: Answering) {
  const [held] = await transaction
    .select({ role: personProjectRoles.role })
    .from(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, project.id),
        eq(personProjectRoles.personId, actor)
      )
    )
    .limit(1)

  if (held || (await isActiveClient(transaction, project.id, actor))) {
    throw onProjectAlready()
  }
}

const detailsOf = async ({ transaction, project }: Answering) => {
  const [details] = await transaction
    .select()
    .from(projectDetails)
    .where(eq(projectDetails.projectId, project.id))

  return details!
}

// A co-supervisor may join while the plan includes several supervisors, and unless they
// became a student since they were invited.
async function assertMayCoSupervise(answering: Answering) {
  const { transaction, actor, project, invitation } = answering
  const { workspaceId } = await detailsOf(answering)

  await assertPlanIncludes(transaction, workspaceId, "severalSupervisors")

  // Their own phone is in their profile, where isStudent finds it by the account.
  if (
    await isStudent(transaction, {
      email: invitation.email,
      personId: actor,
      invitedStudents: await invitedStudentsOf(transaction, project.id),
    })
  ) {
    throw isAStudent()
  }
}

async function joinTeam(answering: Answering) {
  const { transaction, actor, invitation } = answering

  const [profile] = await transaction
    .select({ persona: personProfiles.persona })
    .from(personProfiles)
    .where(eq(personProfiles.personId, actor))

  if (profile?.persona !== "student") {
    throw isALecturer()
  }

  const details = await detailsOf(answering)

  await assertRoomForStudent(transaction, details, invitation.id)
  await addWorkspaceMember({
    ctx: { database: transaction, actor },
    input: { workspaceId: details.workspaceId, personId: actor },
  })
}

// Whether the student rule lets the actor supervise.
async function passesStudentRule({
  transaction,
  actor,
  project,
}: Answering): Promise<boolean> {
  const request = await requestOn(transaction, project.id)

  if (!request || request.status === "refused") {
    throw invitationClosed()
  }

  return !(await isStudent(transaction, {
    email: request.supervisorEmail,
    phone: request.supervisorPhone,
    personId: actor,
    invitedStudents: await invitedStudentsOf(transaction, project.id),
  }))
}

type Input = {
  ctx: ActionContext
  input: { invitationId: string }
  now?: Date
}

// Accepts an invitation, which gives the actor their role on the project. A
// student also joins its workspace, and is asked for a share of a closing fee, or of a
// plan, that is split. A chosen supervisor completes the replacement.
// Returns the project, and whether a phase of it waits for the actor's review.
export async function acceptInvitation({
  ctx,
  input: { invitationId },
  now = new Date(),
}: Input): Promise<{
  projectId: string
  hasReview: boolean
  isClient?: true
}> {
  const { projectId, kind, isRefused, emails } = await ctx.database.transaction(
    async (transaction) => {
      const answering = await lockMine(transaction, {
        actor: ctx.actor,
        invitationId,
        now,
      })

      const { actor, project, invitation } = answering

      await assertHoldsNothing(answering)

      if (invitation.kind === "client") {
        const { workspaceId } = await detailsOf(answering)

        await assertPlanIncludes(transaction, workspaceId, "clientPortal")

        const { name, email } = await personOf(transaction, actor)

        await answer(answering, "accepted")
        await transaction.insert(projectClients).values({
          projectId: project.id,
          personId: actor,
          addedAt: now,
        })
        await auditClient(
          { transaction, actor, projectId: project.id },
          {
            step: "accepted",
            invitationId: invitation.id,
            personId: actor,
            email,
          }
        )

        const leader = await leaderOf(transaction, project.id)

        await tellPeople(
          { transaction, actor, projectId: project.id },
          {
            to: leader ? [leader] : [],
            kind: "invitation_answered",
            title: `${name} accepted your invitation to ${project.name}`,
            path: teamPath(project.id),
          }
        )

        return {
          projectId: project.id,
          kind: invitation.kind,
          isRefused: false,
          emails: [],
        }
      }

      if (!(await isSetUp({ ctx: { database: transaction, actor } }))) {
        throw new EngineError("FORBIDDEN", "Set up your account first.")
      }

      if (invitation.kind === "student") {
        await joinTeam(answering)
      }

      if (invitation.kind === "co_supervisor") {
        await assertMayCoSupervise(answering)
      }

      // Nothing is written yet. Refused below, once their request is.
      if (
        invitation.kind === "supervisor" &&
        !(await passesStudentRule(answering))
      ) {
        return {
          projectId: project.id,
          kind: invitation.kind,
          isRefused: true,
          emails: [],
        }
      }

      const roles = rolesOfInvitation(invitation)
      const { name, email } = await personOf(transaction, actor)

      await answer(answering, "accepted")
      await transaction.insert(personProjectRoles).values(
        roles.map((role) => ({
          projectId: project.id,
          personId: actor,
          role,
        }))
      )
      await logAccess(transaction, {
        actor,
        action: "invite_accepted",
        personId: actor,
        email,
        projectId: project.id,
        roles,
      })

      const isReplacement =
        invitation.kind === "supervisor" &&
        (await completeReplacement(transaction, project.id, now)) !== undefined

      if (isReplacement) {
        await tellAccepted(answering, invitation.invitedBy)
      } else {
        const leader = await leaderOf(transaction, project.id)

        await tellPeople(
          { transaction, actor, projectId: project.id },
          {
            to: leader ? [leader] : [],
            kind: "invitation_answered",
            title: `${name} accepted your invitation to ${project.name}`,
            path: teamPath(project.id),
          }
        )
      }

      return {
        projectId: project.id,
        kind: invitation.kind,
        isRefused: false,
        emails:
          invitation.kind === "student"
            ? [
                ...(await askNewcomer(transaction, {
                  project,
                  personId: actor,
                  now,
                })),
                ...(await askNewMember(transaction, {
                  projectId: project.id,
                  personId: actor,
                  now,
                })),
              ]
            : [],
      }
    }
  )

  await sendQueued(ctx, emails)

  // Once it is saved: whoever joined may be the supervisor's match, or the
  // supervisor may have become a student meanwhile. For a supervisor who is a
  // student already it ends their request and tells whoever chooses the next one.
  if (kind === "student" || kind === "supervisor") {
    await recheckSupervisor({ ctx, input: { projectId }, now })
  }

  if (isRefused) {
    throw isAStudent()
  }

  return {
    projectId,
    hasReview:
      kind === "supervisor" &&
      (await phaseWaits(ctx.database, [projectId], now)).has(projectId),
    ...(kind === "client" && { isClient: true as const }),
  }
}

// Declines an invitation. A supervisor's request to be confirmed is withdrawn
// with it, and the leader is also told by email. When the contact or IMHOGEN
// chose them in place of another, those choose again and are told instead.
export async function declineInvitation({
  ctx,
  input: { invitationId },
  now = new Date(),
}: Input): Promise<void> {
  const emails = await ctx.database.transaction(async (transaction) => {
    const answering = await lockMine(transaction, {
      actor: ctx.actor,
      invitationId,
      now,
    })

    const { actor, project, invitation } = answering
    const isSupervisor = invitation.kind === "supervisor"

    // First, so that ending the request finds no invitation to withdraw.
    await answer(answering, "declined")
    await logAccess(transaction, {
      actor,
      action: "invite_withdrawn",
      personId: actor,
      email: invitation.email,
      projectId: project.id,
      roles: rolesOfInvitation(invitation),
    })

    if (invitation.kind === "client") {
      await auditClient(
        { transaction, actor, projectId: project.id },
        {
          step: "declined",
          invitationId: invitation.id,
          email: invitation.email,
        }
      )
    }

    const request = isSupervisor
      ? await requestOn(transaction, project.id)
      : undefined

    if (request && request.status !== "refused") {
      await withdrawLocked(transaction, request, { actor, now })
    }

    const before = isSupervisor
      ? await openReplacementOf(transaction, project.id)
      : undefined

    const replacement =
      before && (await chooseAgain(transaction, project.id, now))

    if (replacement) {
      const declined = await tellDeclined(answering, {
        chosenBy: invitation.invitedBy,
        invitationId: invitation.id,
      })

      // Its last contact may be gone since they were chosen.
      const isMoved =
        before.waitsFor === "contact" && replacement.waitsFor === "imhogen"

      return isMoved && request
        ? [
            ...declined,
            ...(await tellMoved(answering, { replacement, request })),
          ]
        : declined
    }

    const leader = await leaderOf(transaction, project.id)

    if (!leader) {
      return []
    }

    const { name } = await personOf(transaction, actor)
    const title = `${name} declined your invitation to ${project.name}`
    const path = teamPath(project.id)

    await tellPeople(
      { transaction, actor, projectId: project.id },
      { to: [leader], kind: "invitation_answered", title, path }
    )

    return isSupervisor
      ? [
          emailAbout(
            project.id,
            leader,
            "invitation_answered",
            invitation.id,
            () =>
              supervisorDeclined({
                name: leader.name,
                title,
                link: linkTo(path),
              })
          ),
        ]
      : []
  })

  await sendQueued(ctx, emails)
}
