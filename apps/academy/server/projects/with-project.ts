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

import { standingOf, type Decider } from "@/server/supervisors/decider"
import type { Group } from "@/server/supervisors/groups-of"
import {
  confirmedRequestOf,
  lockGroup,
} from "@/server/supervisors/request-rows"

import {
  notTheLeader,
  projectNotActive,
  projectNotFound,
} from "./project-errors"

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

type LockStrength = "no key update" | "update"

// Holds a project's row until the transaction ends, so its changes are made one
// after the other. Every change locks in this order: the project, a group and
// its supervisor request (request-rows.ts), then an invitation or a calendar,
// then a person. Two of them never wait for each other. A change of two linked projects
// holds the source first and the project started from it after that: starting one does,
// and so does its final approval, which may write to the source (`holdsFirst` of
// changeProject). The link never changes, so the source is read before. `strength` is "update" for a
// change that finishes the project: a save on a screen holds the project weakly while
// it waits for the phase, so a project locked fully only at the end would wait for a
// save that waits for it.
export async function lockProject(
  transaction: Transaction,
  projectId: string,
  strength: LockStrength = "no key update"
): Promise<void> {
  if (!isUuid(projectId)) {
    throw projectNotFound()
  }

  await transaction
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for(strength)
}

// A change of a project under way, whoever makes it.
export type InChange = {
  transaction: Transaction
  actor: string
  project: Project
}

export type InProject = OpenedProject & InChange

// Whether a linked project may start from this one: it is under way, or completed
// with its final approval. One that was closed early starts nothing.
export const mayStartLinked = ({ status }: Pick<Project, "status">) =>
  status === "active" || status === "completed"

// What changeProject checks, for a change that locks two projects itself. The caller
// holds the project.
export async function openLocked(
  transaction: Transaction,
  {
    actor,
    projectId,
    leaderOnly,
    allows,
  }: {
    actor: string
    projectId: string
    leaderOnly: boolean
    allows: (project: Project) => boolean
  }
): Promise<InProject> {
  const opened = await openFor(transaction, actor, projectId)

  if (!allows(opened.project)) {
    throw projectNotActive(opened.project)
  }

  if (leaderOnly && !opened.isLeader) {
    throw notTheLeader()
  }

  return { ...opened, transaction, actor }
}

// The same gate for every change of a project. It runs `change` with the
// project locked, and refuses it once the project is closed. `leaderOnly`
// refuses anyone but the leader. `allows` is only for what a project may still do
// once it is completed, such as starting a linked one. `lock` is how firmly the project
// is held (lockProject). `holdsFirst` is another project the change writes to, held before
// this one.
export async function changeProject<Result>(
  {
    ctx: { database, actor },
    projectId,
    leaderOnly = false,
    allows = isActive,
    lock,
    holdsFirst,
  }: {
    ctx: ActionContext
    projectId: string
    leaderOnly?: boolean
    allows?: (project: Project) => boolean
    lock?: LockStrength
    holdsFirst?: string
  },
  change: (inside: InProject) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    if (holdsFirst !== undefined) {
      await lockProject(transaction, holdsFirst)
    }

    await lockProject(transaction, projectId, lock)

    return change(
      await openLocked(transaction, { actor, projectId, leaderOnly, allows })
    )
  })
}

export type InDecision = InChange & {
  details: ProjectDetails
  // The team's department or association, held too.
  group?: Group
  as: Decider
}

// The gate for whoever decides who supervises a team: a contact of its department
// or association, or IMHOGEN's staff, who hold no role on the project. It runs
// `change` with the project and its group locked. Someone on the team, the
// supervisor and anyone else are refused as if the project did not exist, and so
// is everyone until its first phase has opened: until then the leader changes the
// supervisor (invite.ts).
export async function changeAsDecider<Result>(
  {
    ctx: { database, actor },
    projectId,
  }: { ctx: ActionContext; projectId: string },
  change: (inside: InDecision) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    await lockProject(transaction, projectId)

    const [found] = await transaction
      .select({ project: projects, details: projectDetails })
      .from(projects)
      .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
      .where(eq(projects.id, projectId))

    if (!found?.details.firstReadyAt) {
      throw projectNotFound()
    }

    const { project, details } = found

    // Before the check, so a contact removed at this moment decides nothing.
    const group = details.groupId
      ? await lockGroup(transaction, details.groupId)
      : undefined

    const present = await confirmedRequestOf(transaction, projectId)

    const { as, isOnTeam, isSupervisor } = await standingOf(
      transaction,
      actor,
      {
        projectId,
        groupId: details.groupId,
        supervisorEmail: present?.supervisorEmail,
      }
    )

    if (!as || isOnTeam || isSupervisor) {
      throw projectNotFound()
    }

    if (!isActive(project)) {
      throw projectNotActive(project)
    }

    return change({ transaction, actor, project, details, group, as })
  })
}
