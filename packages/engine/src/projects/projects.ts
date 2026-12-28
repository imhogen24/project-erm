import { DrizzleQueryError, and, asc, desc, eq, inArray } from "drizzle-orm"
import { DatabaseError } from "pg"

import { getApp, isClientRole } from "../app/app-definition"
import { writeAudit } from "../audit/audit"
import type { Database, Transaction } from "../db"

import {
  personProjectRoles,
  projectStatuses,
  projects,
  toolRecords,
  type ProjectStatus,
  type RecordState,
} from "../db/schema"
import { EngineError } from "../errors/engine-error"

import {
  PermissionDeniedError,
  assertCompanyRole,
  assertHoldsRole,
  companyRolesOf,
  roleAllows,
  rolesOn,
} from "../permissions/permissions"
import type { AppRole, AppServiceTrack } from "../register"

import { systemActor } from "../system/system"

import type { ToolDefinition } from "../tools/define-tool"
import { servesTrack } from "../workflow/tracks"
import {
  repeatsPerCycle,
  toolGates,
  toolNotes,
  toolStatus,
} from "../workflow/workflow"
import { cyclesOf, type CycleEntry } from "../records/cycles"

export { projectStatuses }

export type { ProjectStatus }

export class DuplicateRequestIdError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export class InvalidServiceTrackError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export class InvalidProjectStatusError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export class ProjectNotActiveError extends EngineError {
  constructor(message: string) {
    super("INVALID_STATE", message)
  }
}

export class ProjectStatusReasonMissingError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export class RequestIdMissingError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export type Project = {
  id: string
  name: string
  requestId: string
  serviceTrack: AppServiceTrack
  status: ProjectStatus
}

export type ProjectSummary = Project & { roles: AppRole[] }

// A void record never shows; a tool with only void records is not started.
export type ToolState = Exclude<RecordState, "void"> | "notStarted"

export type ProjectOverview = Project & {
  // The day the machine was handed over and its warranty starts, once
  // D11.4 locks, or null before.
  handoverDate: string | null
  warrantyStartDate: string | null
  tools: {
    toolId: string
    name: string
    workbook: string
    state: ToolState
    // Null when the tool can be opened. Otherwise it cannot be opened yet, and
    // this names the tools it waits on (empty when the reason is the project,
    // such as it being on hold).
    waitingOn: string[] | null
    // What a closed tool says about why, such as "This tool opens after D1.4
    // is delivered.", or null.
    note: string | null
    // A tool run once per payment milestone, such as D3.3: each cycle's
    // record, and the next cycle while it is open. Left out for any other.
    cycles?: CycleEntry[]
  }[]
  // The project's tools this person's roles may not open, by name only, so
  // the side tree can show them greyed out. Never a tool's state or answers.
  // Empty for a client, who sees only the tools shared with them.
  noAccess: { toolId: string; name: string; workbook: string }[]
}

type NewProject = {
  name: string
  serviceTrack: AppServiceTrack
  requestId: string
}

const columns = {
  id: projects.id,
  name: projects.name,
  requestId: projects.requestId,
  serviceTrack: projects.serviceTrack,
  status: projects.status,
}

// The request ID is the website's, so the client and the team quote the same
// one. The unique rule on the column refuses a second project with it, even
// when both are created at the same moment. A new project is active.
export async function createProject(
  database: Database,
  actor: string,
  input: NewProject
): Promise<Project> {
  try {
    return await database.transaction((transaction) =>
      createProjectIn(transaction, actor, input)
    )
  } catch (error) {
    // Drizzle wraps the driver's error, so the broken rule is on its cause.
    if (
      error instanceof DrizzleQueryError &&
      error.cause instanceof DatabaseError &&
      error.cause.constraint === "projects_request_id_unique"
    ) {
      throw new DuplicateRequestIdError(
        `Request ID ${input.requestId} is already used by another project`
      )
    }

    throw error
  }
}

// The same, inside the caller's transaction, so the website intake saves a
// project together with its copy of the request. Only the system, for the
// intake, or the app's admin (`access.admin`, the ERM's IT/Admin) may create
// one.
export async function createProjectIn(
  transaction: Transaction,
  actor: string,
  input: NewProject
): Promise<Project> {
  if (actor !== systemActor) {
    await assertCompanyRole(transaction, actor, getApp().access.admin)
  }

  if (input.requestId.trim() === "") {
    throw new RequestIdMissingError("A project needs a request ID")
  }

  const tracks = getApp().tracks

  if (!tracks.includes(input.serviceTrack)) {
    throw new InvalidServiceTrackError(
      `A project needs a service track: ${tracks.join(" or ")}`
    )
  }

  const [project] = await transaction
    .insert(projects)
    .values({
      name: input.name,
      requestId: input.requestId,
      serviceTrack: input.serviceTrack,
    })
    .returning(columns)

  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId: project!.id,
      actor,
      action: "created",
    },
    [
      { field: "name", oldValue: null, newValue: project!.name },
      { field: "request_id", oldValue: null, newValue: project!.requestId },
      {
        field: "service_track",
        oldValue: null,
        newValue: project!.serviceTrack,
      },
      { field: "status", oldValue: null, newValue: project!.status },
    ]
  )

  return project!
}

// Sets a project's status inside the caller's transaction, without checking who
// asks: the caller does. The row is held until the transaction ends, so records
// being created or moved finish first, and none start until the new status is
// saved.
export async function unsafeSetProjectStatusIn(
  transaction: Transaction,
  actor: string,
  projectId: string,
  status: ProjectStatus,
  reason: string
): Promise<Project> {
  const trimmed = reason.trim()

  if (trimmed === "") {
    throw new ProjectStatusReasonMissingError("A status change needs a reason")
  }

  if (!projectStatuses.includes(status)) {
    throw new InvalidProjectStatusError(`${status} is not a project status`)
  }

  const [current] = await transaction
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("update")

  if (!current) {
    throw new EngineError("NOT_FOUND", "Project not found")
  }

  if (current.status === status) {
    throw new InvalidProjectStatusError(`This project is already ${status}`)
  }

  const [updated] = await transaction
    .update(projects)
    .set({ status })
    .where(eq(projects.id, projectId))
    .returning(columns)

  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId,
      actor,
      action: "transitioned",
      reason: trimmed,
    },
    [{ field: "status", oldValue: current.status, newValue: status }]
  )

  return updated!
}

// Only the project's status setter (`access.statusSetter`, the ERM's PM) can
// do it for now, and only with a reason. The row is held until the transaction
// ends, so records being created or moved finish first, and none start until
// the new status is saved.
export async function setProjectStatus(
  database: Database,
  actor: string,
  projectId: string,
  status: ProjectStatus,
  reason: string
): Promise<Project> {
  await assertHoldsRole(database, actor, projectId, [
    getApp().access.statusSetter,
  ])

  return database.transaction((transaction) =>
    unsafeSetProjectStatusIn(transaction, actor, projectId, status, reason)
  )
}

// Runs inside the transaction that creates or moves records, after the
// permission check has confirmed the project exists. The key share lock waits
// for a status change in progress and holds one off until the transaction
// ends, without blocking other records or a rollback.
export async function assertProjectActive(
  transaction: Transaction,
  projectId: string
): Promise<void> {
  const [project] = await transaction
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("key share")

  if (project!.status !== "active") {
    throw new ProjectNotActiveError(
      `This project is ${project!.status}, so its records are read only`
    )
  }
}

// The projects this person holds at least one role on, sorted by name. A
// company-wide admin (the ERM's IT/Admin) holds it on every project, so they
// see every project, with their project roles added. A qualification adds no
// project.
export async function listProjectsFor(
  database: Database,
  actor: string
): Promise<ProjectSummary[]> {
  const [rows, companyWide] = await Promise.all([
    database
      .select({ ...columns, role: personProjectRoles.role })
      .from(personProjectRoles)
      .innerJoin(projects, eq(projects.id, personProjectRoles.projectId))
      .where(eq(personProjectRoles.personId, actor))
      .orderBy(
        asc(projects.name),
        asc(projects.id),
        asc(personProjectRoles.role)
      ),
    companyRolesOf(database, actor),
  ])

  // One row per role, so a person with two roles on a project gives two rows.
  const byProject = new Map<string, ProjectSummary>()

  for (const { role, ...row } of rows) {
    const project = byProject.get(row.id)

    if (project) {
      project.roles.push(role)
    } else {
      byProject.set(row.id, { ...row, roles: [role] })
    }
  }

  const admin = getApp().access.admin

  if (!companyWide.includes(admin)) {
    return [...byProject.values()]
  }

  const every = await database
    .select(columns)
    .from(projects)
    .orderBy(asc(projects.name), asc(projects.id))

  return every.map((project) => {
    const held = new Set<AppRole>([
      admin,
      ...(byProject.get(project.id)?.roles ?? []),
    ])

    return {
      ...project,
      roles: getApp().roles.filter((role) => held.has(role)),
    }
  })
}

// The tools this person may read on the project, each with the state of its
// newest record. The caller passes the tools, since server/ must not import
// from workbooks/.
export async function getProjectOverview(
  database: Database,
  actor: string,
  projectId: string,
  tools: readonly ToolDefinition[]
): Promise<ProjectOverview> {
  const held = await rolesOn(database, actor, projectId)

  // A project that does not exist also has no roles, so both get the same
  // refusal and the answer never reveals which projects exist.
  if (held.length === 0) {
    throw new PermissionDeniedError("This person is not on this project")
  }

  const [project] = await database
    .select({
      ...columns,
      handoverDate: projects.handoverDate,
      warrantyStartDate: projects.warrantyStartDate,
    })
    .from(projects)
    .where(eq(projects.id, projectId))

  // Only the tools of the project's own track: a Tier 1 project never lists
  // a T3 tool, and a Tier 3 project never lists the Tier 1 tool a T3 one
  // replaces.
  const ofTrack = tools.filter((tool) =>
    servesTrack(tool, project!.serviceTrack)
  )

  const readable = ofTrack.filter((tool) => roleAllows(held, tool.id, "read"))

  const noAccess = held.some(isClientRole)
    ? []
    : ofTrack.flatMap(({ id, name, workbook }) =>
        roleAllows(held, id, "read") ? [] : [{ toolId: id, name, workbook }]
      )

  const records =
    readable.length === 0
      ? []
      : await database
          .select({ toolId: toolRecords.toolId, state: toolRecords.state })
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, projectId),
              inArray(
                toolRecords.toolId,
                readable.map((tool) => tool.id)
              )
            )
          )
          .orderBy(desc(toolRecords.createdAt), desc(toolRecords.id))

  // Newest first, so the first record seen for a tool is the one that counts.
  // Void records are kept only for reference after a workbook rollback.
  const newest = new Map<string, Exclude<RecordState, "void">>()

  for (const record of records) {
    if (record.state !== "void" && !newest.has(record.toolId)) {
      newest.set(record.toolId, record.state)
    }
  }

  // A tool with a record can always be opened. One without can be opened
  // only once the workflow lets it start; until then it says what it waits on.
  const unstarted = readable.flatMap((tool) =>
    newest.has(tool.id) ? [] : [tool.id]
  )

  const gates =
    unstarted.length === 0
      ? new Map<string, string[] | null>()
      : await toolGates(database, projectId, unstarted)

  const notes =
    unstarted.length === 0
      ? new Map<string, string>()
      : await toolNotes(database, projectId, unstarted)

  // A tool run once per payment milestone lists its cycles, and reads as not
  // started while its next cycle is open, such as D3.3 once the one before
  // was approved.
  const cycles = new Map<string, CycleEntry[]>()

  for (const tool of readable) {
    if (repeatsPerCycle(tool.id) && newest.has(tool.id)) {
      const status = await toolStatus(database, projectId, tool.id)

      cycles.set(tool.id, await cyclesOf(database, projectId, tool.id, status))
    }
  }

  const stateOf = (toolId: string) =>
    cycles.get(toolId)?.at(-1)?.state ?? newest.get(toolId) ?? "notStarted"

  return {
    ...project!,
    tools: readable.map((tool) => ({
      toolId: tool.id,
      name: tool.name,
      workbook: tool.workbook,
      state: stateOf(tool.id),
      waitingOn: gates.get(tool.id) ?? null,
      note: notes.get(tool.id) ?? null,
      ...(cycles.has(tool.id) && { cycles: cycles.get(tool.id) }),
    })),
    noAccess,
  }
}
