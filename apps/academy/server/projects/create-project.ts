import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { nextNumber } from "@imhogen/engine/numbering"
import type { Reader } from "@imhogen/engine/permissions"
import { and, count, eq, inArray } from "drizzle-orm"

import {
  personProfiles,
  personProjectRoles,
  projectDetails,
  projects,
  workspaces,
  type ServiceTrack,
  type Workspace,
} from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { projectFields, type ProjectForm } from "@/lib/project-fields"
import { openTracks, trackOf } from "@/lib/project-routes"
import { sequences } from "@/server/app-definition"
import { checkLimit } from "@/server/workspaces/check-limit"
import { holdMember } from "@/server/workspaces/hold-member"
import { withWorkspace } from "@/server/workspaces/with-workspace"
import {
  invalidInput,
  workspaceNotFound,
} from "@/server/workspaces/workspace-errors"

import { notAStudent } from "./project-errors"
import { logAccess, personOf } from "./project-people"
import { groupStored } from "./team-group"

// Whether this person's profile says Student. Only a student starts a project.
export async function saysStudent(
  database: Reader,
  personId: string
): Promise<boolean> {
  const [profile] = await database
    .select({ persona: personProfiles.persona })
    .from(personProfiles)
    .where(eq(personProfiles.personId, personId))

  return profile?.persona === "student"
}

// The projects of a workspace that count against its plan.
async function countActiveProjects(
  database: Reader,
  workspaceId: string
): Promise<number> {
  const [found] = await database
    .select({ active: count() })
    .from(projectDetails)
    .innerJoin(projects, eq(projects.id, projectDetails.projectId))
    .where(
      and(
        eq(projectDetails.workspaceId, workspaceId),
        inArray(projects.status, ["active", "on_hold"])
      )
    )

  return found!.active
}

async function assertRoomForProject(database: Reader, workspace: Workspace) {
  checkLimit({
    workspace,
    limit: "activeProjects",
    inUse: await countActiveProjects(database, workspace.id),
  })
}

// Why no project can start in this workspace now: its plan's limit, in the
// words people see. Nothing while one can.
export async function whyNoNewProject(
  database: Reader,
  workspace: Workspace
): Promise<string | undefined> {
  try {
    await assertRoomForProject(database, workspace)

    return undefined
  } catch (error) {
    if (isEngineError(error, "LIMIT_EXCEEDED")) {
      return error.message
    }

    throw error
  }
}

async function lockWorkspace(transaction: Transaction, workspaceId: string) {
  const [workspace] = await transaction
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for("no key update")

  return workspace!
}

// Starts a project in a workspace. The student who fills in the form leads it.
// The project, its answers, the role and the log lines are saved together. The
// workspace's row is locked while its projects are counted, so two started at
// once never pass the plan's limit.
//
// `open` is the routes a project may take, and `now` the day the defence must
// be after.
export async function createProject({
  ctx: { database, actor },
  input: { workspaceId, form },
  now = new Date(),
  open = openTracks,
}: {
  ctx: ActionContext
  input: { workspaceId: string; form: ProjectForm }
  now?: Date
  open?: readonly ServiceTrack[]
}): Promise<{ projectId: string }> {
  return database.transaction(async (transaction) => {
    await withWorkspace({
      ctx: { database: transaction, actor },
      input: { workspaceId },
    })

    // Whoever leaves another project of it now stays, or is out already.
    if (!(await holdMember(transaction, { workspaceId, personId: actor }))) {
      throw workspaceNotFound()
    }

    if (!(await saysStudent(transaction, actor))) {
      throw notAStudent()
    }

    const parsed = projectFields({ today: dayOf(now), open }).safeParse(form)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const workspace = await lockWorkspace(transaction, workspaceId)

    await assertRoomForProject(transaction, workspace)

    const { title, group, ...answers } = parsed.data
    const requestId = await nextNumber(transaction, sequences, "project", now)

    const [project] = await transaction
      .insert(projects)
      .values({ name: title, requestId, serviceTrack: trackOf(answers) })
      .returning()

    const projectId = project!.id

    const details = {
      ...answers,
      ...(await groupStored(transaction, answers.teamKind, group)),
    }

    await transaction
      .insert(projectDetails)
      .values({ ...details, projectId, workspaceId })
    await transaction
      .insert(personProjectRoles)
      .values({ projectId, personId: actor, role: "PL" })

    const created = {
      name: title,
      request_id: requestId,
      service_track: project!.serviceTrack,
      status: project!.status,
      workspace_id: workspaceId,
      ...details,
    }

    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "created" },
      Object.entries(created).map(([field, newValue]) => ({
        field,
        oldValue: null,
        newValue,
      }))
    )
    await logAccess(transaction, {
      actor,
      action: "roles_added",
      personId: actor,
      email: (await personOf(transaction, actor)).email,
      projectId,
      roles: ["PL"],
    })

    return { projectId }
  })
}
