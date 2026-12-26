import { and, asc, eq, inArray } from "drizzle-orm"

import { getApp, shownToolId } from "../app/app-definition"
import type { Database } from "../db"
import { personCompanyRoles, personProjectRoles, projects } from "../db/schema"
import { EngineError } from "../errors/engine-error"
import type { AppRole } from "../register"
import { tools } from "../tools/registry"

// What a role may do with a tool, as an app's permissions matrix gives it:
// read and write, only read, or read and approve.
export type Access = "RW" | "RO" | "RA"

export type Action = "read" | "write" | "approve"

// For each tool, the access each role has. A role that is missing has none.
export type AccessMatrix = Readonly<
  Record<string, Partial<Record<AppRole, Access>>>
>

export class PermissionDeniedError extends EngineError {
  constructor(message: string) {
    super("FORBIDDEN", message)
  }
}

// Every check only reads, so it runs as well inside a caller's transaction.
export type Reader = Pick<Database, "select">

type Row = Partial<Record<AppRole, Access>>

export function accessRow(
  toolId: string,
  table: AccessMatrix = getApp().access.matrix
): Row | undefined {
  return Object.hasOwn(table, toolId) ? table[toolId] : undefined
}

// The roles that fill a tool in: those the matrix gives RW, and those named
// in the app's `extraWriters`, in the order of the app's roles.
export function writingRoles(toolId: string): AppRole[] {
  const { roles, access } = getApp()
  const row = accessRow(toolId) ?? {}
  const extra = access.extraWriters.get(toolId) ?? []
  const only = tools.getTool(toolId)?.writers

  return roles.filter(
    (role) =>
      (row[role] === "RW" ||
        (row[role] !== undefined && extra.includes(role))) &&
      (!only || only.includes(role))
  )
}

const grants: Record<Access, readonly Action[]> = {
  RW: ["read", "write"],
  RO: ["read"],
  RA: ["read", "approve"],
}

// Any one of the roles is enough, so a person with several roles gets the union.
// A tool that is not in the table allows nothing.
export function roleAllows(
  roles: readonly AppRole[],
  toolId: string,
  action: Action
): boolean {
  const { extraApprovers, extraWriters } = getApp().access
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

// The roles a person holds company-wide: those that count on every project,
// such as the ERM's IT/Admin, and the qualifications, which give no access by
// themselves.
export async function companyRolesOf(
  database: Reader,
  actor: string
): Promise<AppRole[]> {
  const held = await database
    .select({ role: personCompanyRoles.role })
    .from(personCompanyRoles)
    .where(eq(personCompanyRoles.personId, actor))
    .orderBy(asc(personCompanyRoles.role))

  return held.map((row) => row.role)
}

// The company-wide roles that count on every project, such as the ERM's
// IT/Admin and MKT.
export function everyProjectRoles(): readonly AppRole[] {
  return getApp().access.everyProjectRoles
}

// The roles a person holds on a project: those given on it plus company-wide
// roles that count on every project, each once. Any other
// company-wide role is a qualification and is never added, so access comes only
// from being assigned to the project. Empty when they hold none, or the project
// does not exist, so these roles never reveal which projects exist.
export async function rolesOn(
  database: Reader,
  actor: string,
  projectId: string
): Promise<AppRole[]> {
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
          inArray(personCompanyRoles.role, [...everyProjectRoles()])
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

  // The app may make a tool only read for now, such as the ERM's later
  // workbooks while its work is halted.
  const readOnlyNow = getApp().readOnlyNow

  return (
    action === "read" ||
    !readOnlyNow ||
    !(await readOnlyNow(database, projectId, toolId))
  )
}

// For the few actions that belong to one role on the project rather than to a
// tool, such as a PM rolling back a workbook.
export async function assertHoldsRole(
  database: Reader,
  actor: string,
  projectId: string,
  roles: readonly AppRole[]
): Promise<void> {
  const held = await rolesOn(database, actor, projectId)

  if (!roles.some((each) => held.includes(each))) {
    throw new PermissionDeniedError(
      `Only the ${roles.join(" or ")} of this project may do this`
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
      `This person may not ${action} ${shownToolId(toolId)} on this project`
    )
  }
}

// For the actions that belong to a role across the company rather than on one
// project, such as an IT/Admin giving access.
export async function assertCompanyRole(
  database: Reader,
  actor: string,
  role: AppRole
): Promise<void> {
  if (!(await companyRolesOf(database, actor)).includes(role)) {
    throw new PermissionDeniedError(`Only a company-wide ${role} may do this`)
  }
}

// Who may ask for a change to a locked record: whoever may write the tool, and
// the few roles named for it in the app's extraChangeRequesters. Nobody may for a tool
// that can never change once locked, such as D2.6's baseline.
export function mayRequestChange(
  roles: readonly AppRole[],
  toolId: string
): boolean {
  const { extraChangeRequesters } = getApp().access

  if (tools.getTool(toolId)?.noChangeRequests) {
    return false
  }

  return (
    roleAllows(roles, toolId, "write") ||
    roles.some((role) => extraChangeRequesters.get(toolId)?.includes(role))
  )
}
