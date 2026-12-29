import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import { projectEmails, workspaces, type ProjectEmail } from "@/db/schema"
import { ourTeamText, type EmailFacts } from "@/lib/project-emails/rules"
import { isStudentRole, leaderOf } from "@/server/projects/project-people"
import { groupShown } from "@/server/projects/team-group"
import {
  changeProject,
  type InProject,
  type OpenedProject,
  type Project,
} from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { checkLimit, limitsOf } from "@/server/workspaces/check-limit"

import {
  emailNotFound,
  NoDraftEmailError,
  onlyLeaderSends,
  onlyTheTeam,
} from "./email-errors"

// Who may read and write the official emails of a project, and when.

type Asker = Pick<ActionContext, "database" | "actor">

type Opened = Pick<OpenedProject, "project" | "details" | "roles" | "isLeader">

export const isStudentOn = ({ roles }: Pick<Opened, "roles">) =>
  roles.some(isStudentRole)

// Whether this person reads drafts, and the addresses of every email: a student and the
// confirmed supervisor. Everyone else on the project reads only what was sent, without
// the addresses.
export const readsDrafts = async (
  { database, actor }: Asker,
  opened: Opened
): Promise<boolean> =>
  isStudentOn(opened) ||
  (opened.roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, {
      projectId: opened.project.id,
      personId: actor,
    })))

// Emails are written while the project is active, and after its final approval, so a team
// can share its result. One that was closed early only shows them.
export const takesEmails = ({ status }: Pick<Project, "status">) =>
  status === "active" || status === "completed"

export async function workspaceOf(
  database: Reader,
  { details }: Pick<Opened, "details">
) {
  const [workspace] = await database
    .select({
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(workspaces)
    .where(eq(workspaces.id, details.workspaceId))

  return workspace!
}

const planHasEmails = async (database: Reader, opened: Opened) =>
  limitsOf(await workspaceOf(database, opened)).emailBuilder

// Whether the page is there: the plan includes emails, or there is one to read.
export async function hasEmailsPage(
  asker: Asker,
  opened: Opened
): Promise<boolean> {
  if (await planHasEmails(asker.database, opened)) {
    return true
  }

  const [any] = await asker.database
    .select({ id: projectEmails.id })
    .from(projectEmails)
    .where(
      and(
        eq(projectEmails.projectId, opened.project.id),
        (await readsDrafts(asker, opened))
          ? undefined
          : eq(projectEmails.state, "sent")
      )
    )
    .limit(1)

  return any !== undefined
}

// What this person may do with the emails now, for the pages.
export async function mayOnEmails(
  { database }: Asker,
  opened: Opened
): Promise<{ write: boolean; send: boolean; delete: boolean }> {
  const isOpen = isStudentOn(opened) && takesEmails(opened.project)
  const write = isOpen && (await planHasEmails(database, opened))

  return { write, send: write && opened.isLeader, delete: isOpen }
}

// The gate of everything written about emails, with the project locked. `sends` is for
// what only the leader does. Deleting a draft does not need the plan.
export function changeEmails<Result>(
  {
    ctx,
    projectId,
    sends = false,
    needsPlan = true,
  }: {
    ctx: ActionContext
    projectId: string
    sends?: boolean
    needsPlan?: boolean
  },
  change: (inside: InProject) => Promise<Result>
): Promise<Result> {
  return changeProject(
    { ctx, projectId, allows: takesEmails },
    async (inside) => {
      if (!isStudentOn(inside)) {
        throw onlyTheTeam()
      }

      if (sends && !inside.isLeader) {
        throw onlyLeaderSends()
      }

      if (needsPlan) {
        checkLimit({
          workspace: await workspaceOf(inside.transaction, inside),
          limit: "emailBuilder",
        })
      }

      return change(inside)
    }
  )
}

// One email of the project. The ID comes from the browser, so it can be any text.
export async function emailOf(
  database: Reader,
  projectId: string,
  emailId: string
): Promise<ProjectEmail> {
  const [email] = isUuid(emailId)
    ? await database
        .select()
        .from(projectEmails)
        .where(
          and(
            eq(projectEmails.id, emailId),
            eq(projectEmails.projectId, projectId)
          )
        )
    : []

  if (!email) {
    throw emailNotFound()
  }

  return email
}

// The same for a change of a draft. The project is locked, and so is every other change.
export async function draftOf(
  transaction: Transaction,
  projectId: string,
  emailId: string
): Promise<ProjectEmail> {
  const email = await emailOf(transaction, projectId, emailId)

  if (email.state !== "draft") {
    throw new NoDraftEmailError()
  }

  return email
}

// What the app fills in, as it is now.
export async function factsOf(
  database: Reader,
  { project, details }: Pick<Opened, "project" | "details">
): Promise<EmailFacts> {
  const leader = await leaderOf(database, project.id)

  return {
    projectTitle: project.name,
    requestId: project.requestId,
    senderName: leader!.name,
    replyTo: leader!.email.toLowerCase(),
    ourTeam: ourTeamText(details.teamKind, await groupShown(database, details)),
  }
}
