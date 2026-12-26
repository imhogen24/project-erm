import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { rolesOn, type Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import {
  projectDetails,
  projects,
  type ProjectDetails,
  type Role,
} from "@/db/schema"

import { notTheLeader, projectClosed, projectNotFound } from "./project-errors"

export type Project = typeof projects.$inferSelect

export type OpenedProject = {
  project: Project
  details: ProjectDetails
  // The person's own, never empty.
  roles: Role[]
  isLeader: boolean
}

export const isActive = ({ status }: Pick<Project, "status">) =>
  status === "active"

// Only the leader changes the form, and only until the first phase has been
// submitted (changeForm).
export const mayChangeForm = ({ project, details, isLeader }: OpenedProject) =>
  isLeader && isActive(project) && details.firstPhaseSubmittedAt === null

async function openFor(
  database: Reader,
  actor: string,
  projectId: string
): Promise<OpenedProject> {
  const [found] = await database
    .select({ project: projects, details: projectDetails })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(eq(projects.id, projectId))

  const roles = await rolesOn(database, actor, projectId)

  if (!found || roles.length === 0) {
    throw projectNotFound()
  }

  return { ...found, roles, isLeader: roles.includes("PL") }
}

// The one gate for every page of a project. The actor is the signed-in person.
// Only a role on the project lets them in: being in its workspace, or IMHOGEN's
// staff, does not. Anyone else is refused exactly as if it did not exist.
export async function openProject({
  ctx: { database, actor },
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<OpenedProject> {
  // The id comes from the address, so it can be any text.
  if (!isUuid(projectId)) {
    throw projectNotFound()
  }

  return openFor(database, actor, projectId)
}

// Holds a project's row until the transaction ends, so its changes are made one
// after the other. Every change locks in this order: the project, a group and
// its supervisor request (request-rows.ts), then an invitation or a calendar,
// then a person. Two of them never wait for each other.
export async function lockProject(
  transaction: Transaction,
  projectId: string
): Promise<void> {
  if (!isUuid(projectId)) {
    throw projectNotFound()
  }

  await transaction
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("no key update")
}

export type InProject = OpenedProject & {
  transaction: Transaction
  actor: string
}

// The same gate for every change of a project. It runs `change` with the
// project locked, and refuses it once the project is closed. `leaderOnly`
// refuses anyone but the leader.
export async function changeProject<Result>(
  {
    ctx: { database, actor },
    projectId,
    leaderOnly = false,
  }: { ctx: ActionContext; projectId: string; leaderOnly?: boolean },
  change: (inside: InProject) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    await lockProject(transaction, projectId)

    const opened = await openFor(transaction, actor, projectId)

    if (!isActive(opened.project)) {
      throw projectClosed()
    }

    if (leaderOnly && !opened.isLeader) {
      throw notTheLeader()
    }

    return change({ ...opened, transaction, actor })
  })
}
