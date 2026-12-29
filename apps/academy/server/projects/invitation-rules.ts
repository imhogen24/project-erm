import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, count, eq, gte, ne } from "drizzle-orm"

import {
  people,
  projectInvitations,
  workspaces,
  type ProjectDetails,
  type ProjectInvitation,
} from "@/db/schema"
import { pathAs } from "@/lib/auth-page"
import { inboxOf } from "@/lib/email-address"
import { asKind } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import { INVITATIONS_PATH } from "@/lib/project-paths"
import { activeClientsOn } from "@/server/clients/open-as-client"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { projectInvitation } from "@/server/email/templates/project-invitation"
import { accountWith } from "@/server/supervisors/request-rows"
import { checkLimit } from "@/server/workspaces/check-limit"

import { rolesOfInvitation } from "./invitation-roles"
import { onProjectAlready, tooManyInvitations } from "./project-errors"
import { everyoneOn, logAccess, personOf, studentsOn } from "./project-people"
import { tellPeople } from "./tell-people"
import type { InChange } from "./with-project"

const MOST_A_DAY = 20

// Days are read in UTC, which is Ghana's time.
export const startOfDay = (now: Date) => new Date(`${dayOf(now)}T00:00:00Z`)

const pendingOn = (projectId: string) =>
  and(
    eq(projectInvitations.projectId, projectId),
    eq(projectInvitations.status, "pending")
  )

// A person is on a project in one way only, whichever address of an inbox was
// typed.
export async function assertNotOnProject(
  database: Reader,
  projectId: string,
  email: string
): Promise<void> {
  const invited = await database
    .select({ email: projectInvitations.email })
    .from(projectInvitations)
    .where(pendingOn(projectId))

  const known = [
    ...(await everyoneOn(database, projectId)),
    ...(await activeClientsOn(database, projectId)),
    ...invited,
  ]

  if (known.some((each) => inboxOf(each.email) === inboxOf(email))) {
    throw onProjectAlready()
  }
}

// Refuses one more student than the workspace's plan allows. Those who are on
// the team and those invited count, each once. Call it with the project locked.
// `except` is the invitation that is being accepted.
export async function assertRoomForStudent(
  transaction: Transaction,
  { projectId, workspaceId }: ProjectDetails,
  except?: string
): Promise<void> {
  const [workspace] = await transaction
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  const [invited] = await transaction
    .select({ students: count() })
    .from(projectInvitations)
    .where(
      and(
        pendingOn(projectId),
        eq(projectInvitations.kind, "student"),
        except ? ne(projectInvitations.id, except) : undefined
      )
    )

  checkLimit({
    workspace: workspace!,
    limit: "studentsInTeam",
    inUse:
      (await studentsOn(transaction, projectId)).length + invited!.students,
  })
}

// Refuses the 21st invitation a person sends in a day, on any project. An
// invitation goes out at most once a day, so its last sending is enough to
// count by. Their own row is held, so two sent at once are counted one after
// the other.
export async function assertMaySend(
  transaction: Transaction,
  personId: string,
  now: Date
): Promise<void> {
  await transaction
    .select({ id: people.id })
    .from(people)
    .where(eq(people.id, personId))
    .for("no key update")

  const [sent] = await transaction
    .select({ today: count() })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.lastSentBy, personId),
        gte(projectInvitations.lastSentAt, startOfDay(now))
      )
    )

  if (sent!.today >= MOST_A_DAY) {
    throw tooManyInvitations(MOST_A_DAY)
  }
}

// Whether the email has a confirmed account, and where its invitation is answered:
// at Invitations, or at sign-up for anyone else. Which of the two it was is shown to
// nobody.
export async function answerAt(
  transaction: Transaction,
  { email, kind }: Pick<ProjectInvitation, "email" | "kind">
): Promise<{ account?: string; link: string }> {
  const account = await accountWith(transaction, email)

  const as =
    kind === "client" ? undefined : kind === "student" ? "student" : "lecturer"

  return {
    account,
    link: linkTo(account ? INVITATIONS_PATH : pathAs("/sign-up", as)),
  }
}

// Tells the invited person: in the bell when they have an account, and by the
// email it returns.
export async function tellInvited(
  { transaction, actor, project }: InChange,
  invitation: ProjectInvitation
): Promise<QueuedEmail> {
  const { name: invitedBy } = await personOf(transaction, actor)
  const { account, link } = await answerAt(transaction, invitation)

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: account ? [{ id: account }] : [],
      kind: "project_invited",
      title: `${invitedBy} invites you to ${project.name}`,
      text: `As ${asKind[invitation.kind]}`,
      path: INVITATIONS_PATH,
    }
  )

  return {
    to: invitation.email,
    kind: "project_invited",
    key: `project-invitation-${invitation.id}-${dayOf(invitation.lastSentAt)}`,
    projectId: project.id,
    write: () =>
      projectInvitation({
        name: invitation.name,
        project: project.name,
        invitedBy,
        as: asKind[invitation.kind],
        isNew: account === undefined,
        link,
      }),
  }
}

// Saves an invitation with its log line. The caller has checked everything.
export async function addInvitation(
  { transaction, actor, project }: InChange,
  values: Pick<ProjectInvitation, "name" | "email" | "kind"> &
    Partial<Pick<ProjectInvitation, "roles" | "title">>,
  now: Date
): Promise<ProjectInvitation> {
  const [invitation] = await transaction
    .insert(projectInvitations)
    .values({
      ...values,
      projectId: project.id,
      invitedBy: actor,
      invitedAt: now,
      lastSentBy: actor,
      lastSentAt: now,
    })
    .returning()

  await logAccess(transaction, {
    actor,
    action: "invited",
    email: invitation!.email,
    projectId: project.id,
    roles: rolesOfInvitation(invitation!),
  })

  return invitation!
}

// Whether an association's mentor may be invited: only to its own projects.
export const takesMentors = ({ teamKind }: Pick<ProjectDetails, "teamKind">) =>
  teamKind === "student_association"

// The open invitation, locked so that it is answered once. Nothing for one that
// was answered or withdrawn. The project is locked before it.
export async function lockPending(
  transaction: Transaction,
  invitationId: string
): Promise<ProjectInvitation | undefined> {
  const [invitation] = await transaction
    .select()
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.id, invitationId),
        eq(projectInvitations.status, "pending")
      )
    )
    .for("update")

  return invitation
}
