import { and, asc, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import {
  personCompanyRoles,
  personProjectRoles,
  projects,
  type Role,
} from "@/db/schema"
import { tools } from "@/server/tools/registry"

import {
  accessRow,
  extraApprovers,
  extraChangeRequesters,
  extraWriters,
  type Access,
  type Action,
} from "./matrix"
import { haltedFor } from "./work-halted"

export type { Action }

export class PermissionDeniedError extends Error {}

// Every check only reads, so it runs as well inside a caller's transaction.
type Reader = Pick<Database, "select">

const grants: Record<Access, readonly Action[]> = {
  RW: ["read", "write"],
  RO: ["read"],
  RA: ["read", "approve"],
}

// Any one of the roles is enough, so a person with several roles gets the union.
// A tool that is not in the table allows nothing.
export function roleAllows(
  roles: readonly Role[],
  toolId: string,
  action: Action
): boolean {
  const row = accessRow(toolId)

  if (!row) {
    return false
  }

  return roles.some((role) => {
    const access = row[role]

    if (action === "approve" && extraApprovers.get(toolId)?.includes(role)) {
      return access !== undefined
    }

    // A tool locked by its rows' signatures, such as D8.3, is approved by
    // nobody: the RA of whoever signs a row, such as the technician, lets
    // them sign only their own row (signRow).
    if (action === "approve" && tools.getTool(toolId)?.locksWhenRowsSigned) {
      return false
    }

    // A tool that names its approvers lets nobody else approve it, such
    // as D6.5.4's HE, though the matrix gives the LE RA too.
    const approvers = tools.getTool(toolId)?.approvers

    if (action === "approve" && approvers && !approvers.includes(role)) {
      return false
    }

    // A tool that names its writers lets nobody else save it: they may
    // only sign the signatures they are named on (signField).
    const only = tools.getTool(toolId)?.writers

    if (action === "write" && only && !only.includes(role)) {
      return false
    }

    if (action === "write" && extraWriters.get(toolId)?.includes(role)) {
      return access !== undefined
    }

    return access !== undefined && grants[access].includes(action)
  })
}

// The roles a person holds company-wide: IT/Admin, which counts on every
// project, and the qualifications, which give no access by themselves.
export async function companyRolesOf(
  database: Reader,
  actor: string
): Promise<Role[]> {
  const held = await database
    .select({ role: personCompanyRoles.role })
    .from(personCompanyRoles)
    .where(eq(personCompanyRoles.personId, actor))
    .orderBy(asc(personCompanyRoles.role))

  return held.map((row) => row.role)
}

// The company-wide roles that count on every project.
export const everyProjectRoles = ["IT/Admin", "MKT"] as const satisfies Role[]

// The roles a person holds on a project: those given on it plus company-wide
// roles that count on every project (IT/Admin, MKT), each once. Any other
// company-wide role is a qualification and is never added, so access comes only
// from being assigned to the project. Empty when they hold none, or the project
// does not exist, so these roles never reveal which projects exist.
export async function rolesOn(
  database: Reader,
  actor: string,
  projectId: string
): Promise<Role[]> {
  const [onProject, companyWide] = await Promise.all([
    database
      .select({ role: personProjectRoles.role })
      .from(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.personId, actor),
          eq(personProjectRoles.projectId, projectId)
        )
      ),
    database
      .select({ role: personCompanyRoles.role })
      .from(personCompanyRoles)
      .innerJoin(projects, eq(projects.id, projectId))
      .where(
        and(
          eq(personCompanyRoles.personId, actor),
          inArray(personCompanyRoles.role, [...everyProjectRoles])
        )
      ),
  ])

  return [...new Set([...onProject, ...companyWide].map((row) => row.role))]
}

export async function can(
  database: Reader,
  actor: string,
  projectId: string,
  toolId: string,
  action: Action
): Promise<boolean> {
  if (!roleAllows(await rolesOn(database, actor, projectId), toolId, action)) {
    return false
  }

  // A halted project's later workbooks only read (work-halted.ts).
  return action === "read" || !(await haltedFor(database, projectId, toolId))
}

// For the few actions that belong to one role on the project rather than to a
// tool, such as a PM rolling back a workbook.
export async function assertHoldsRole(
  database: Reader,
  actor: string,
  projectId: string,
  role: Role
): Promise<void> {
  if (!(await rolesOn(database, actor, projectId)).includes(role)) {
    throw new PermissionDeniedError(
      `Only the ${role} of this project may do this`
    )
  }
}

export async function assertCan(
  database: Reader,
  actor: string,
  projectId: string,
  toolId: string,
  action: Action
): Promise<void> {
  if (!(await can(database, actor, projectId, toolId, action))) {
    throw new PermissionDeniedError(
      `This person may not ${action} ${toolId} on this project`
    )
  }
}

// For the actions that belong to a role across the company rather than on one
// project, such as an IT/Admin giving access.
export async function assertCompanyRole(
  database: Reader,
  actor: string,
  role: Role
): Promise<void> {
  if (!(await companyRolesOf(database, actor)).includes(role)) {
    throw new PermissionDeniedError(`Only a company-wide ${role} may do this`)
  }
}

// Who may ask for a change to a locked record: whoever may write the tool, and
// the few roles named for it in extraChangeRequesters. Nobody may for a tool
// that can never change once locked, such as D2.6's baseline.
export function mayRequestChange(
  roles: readonly Role[],
  toolId: string
): boolean {
  if (tools.getTool(toolId)?.noChangeRequests) {
    return false
  }

  return (
    roleAllows(roles, toolId, "write") ||
    roles.some((role) => extraChangeRequesters.get(toolId)?.includes(role))
  )
}
