import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNull } from "drizzle-orm"

import {
  people,
  projectClients,
  projectDetails,
  projectInvitations,
  projects,
  type ProjectClient,
  type ProjectDetails,
} from "@/db/schema"
import { theirs } from "@/server/projects/my-invitations"
import { projectNotFound } from "@/server/projects/project-errors"
import type { Project } from "@/server/projects/with-project"

export type ClientProject = {
  project: Project
  details: ProjectDetails
  client: ProjectClient
}

// The one gate for every page, file and PDF of the client portal. Finds the
// project only when this person is an active (not removed) client of it now.
// Every refusal is the same "Page not found", asked on every request so a
// removed client loses access at once.
export async function openAsClient({
  ctx: { database, actor },
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<ClientProject> {
  if (!isUuid(projectId)) {
    throw projectNotFound()
  }

  const [found] = await database
    .select({
      project: projects,
      details: projectDetails,
      client: projectClients,
    })
    .from(projectClients)
    .innerJoin(projects, eq(projects.id, projectClients.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(
      and(
        eq(projectClients.projectId, projectId),
        eq(projectClients.personId, actor),
        isNull(projectClients.removedAt)
      )
    )
    .limit(1)

  if (!found) {
    throw projectNotFound()
  }

  return found
}

export type ActiveClient = {
  id: string
  name: string
  email: string
  addedAt: Date
}

// The active (not removed) clients of a project, in name order.
export function activeClientsOn(
  database: Reader,
  projectId: string
): Promise<ActiveClient[]> {
  return database
    .select({
      id: people.id,
      name: people.name,
      email: people.email,
      addedAt: projectClients.addedAt,
    })
    .from(projectClients)
    .innerJoin(people, eq(people.id, projectClients.personId))
    .where(
      and(
        eq(projectClients.projectId, projectId),
        isNull(projectClients.removedAt)
      )
    )
    .orderBy(asc(people.name), asc(people.id))
}

// Whether this person is an active client of this project right now.
export async function isActiveClient(
  database: Reader,
  projectId: string,
  personId: string
): Promise<boolean> {
  const [found] = await database
    .select({ id: projectClients.id })
    .from(projectClients)
    .where(
      and(
        eq(projectClients.projectId, projectId),
        eq(projectClients.personId, personId),
        isNull(projectClients.removedAt)
      )
    )
    .limit(1)

  return found !== undefined
}

// Whether this person is an active client of at least one project now.
export async function isClientAnywhere(
  database: Reader,
  personId: string
): Promise<boolean> {
  const [found] = await database
    .select({ id: projectClients.id })
    .from(projectClients)
    .where(
      and(
        eq(projectClients.personId, personId),
        isNull(projectClients.removedAt)
      )
    )
    .limit(1)

  return found !== undefined
}

// Whether this person is or ever was a client of any project (for the menu link
// Shared with me).
export async function isOrWasClient(
  database: Reader,
  personId: string
): Promise<boolean> {
  const [found] = await database
    .select({ id: projectClients.id })
    .from(projectClients)
    .where(eq(projectClients.personId, personId))
    .limit(1)

  return found !== undefined
}

// Whether this person's confirmed email was ever invited as a client.
export async function everInvitedAsClient(
  database: Reader,
  personId: string
): Promise<boolean> {
  const [invited] = await database
    .select({ id: projectInvitations.id })
    .from(projectInvitations)
    .innerJoin(people, theirs)
    .where(
      and(
        eq(people.id, personId),
        eq(people.emailVerified, true),
        eq(projectInvitations.kind, "client")
      )
    )
    .limit(1)

  if (invited) {
    return true
  }

  // Also covers a person who is or was in project_clients with a confirmed email.
  const [client] = await database
    .select({ id: projectClients.id })
    .from(projectClients)
    .innerJoin(people, eq(people.id, projectClients.personId))
    .where(
      and(eq(projectClients.personId, personId), eq(people.emailVerified, true))
    )
    .limit(1)

  return client !== undefined
}
