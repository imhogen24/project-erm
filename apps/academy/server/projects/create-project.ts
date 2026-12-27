import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext, TransactionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { nextNumber } from "@imhogen/engine/numbering"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import {
  personProfiles,
  personProjectRoles,
  projectDetails,
  projects,
  workspaces,
  type ProjectDetails,
  type ServiceTrack,
  type Workspace,
} from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { projectFields, type ProjectForm } from "@/lib/project-fields"
import { openTracks, trackOf } from "@/lib/project-routes"
import { sequences } from "@/server/app-definition"
import { holdMember } from "@/server/workspaces/hold-member"
import { withWorkspace } from "@/server/workspaces/with-workspace"
import {
  invalidInput,
  workspaceNotFound,
} from "@/server/workspaces/workspace-errors"

import { assertRoomForProject, type LinkedStart } from "./count-projects"
import { keepsItsRoute, notAStudent } from "./project-errors"
import { logAccess, personOf } from "./project-people"
import { groupStored, type TeamGroup } from "./team-group"
import type { Project } from "./with-project"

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

// Why no project can start in this workspace now: its plan's limit, in the
// words people see. Nothing while one can. `linked` is for one that comes from
// another project.
export async function whyNoNewProject(
  database: Reader,
  workspace: Workspace,
  linked?: LinkedStart
): Promise<string | undefined> {
  try {
    await assertRoomForProject(database, workspace, linked)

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

type NewProject = {
  input: { workspaceId: string; form: ProjectForm }
  now?: Date
  open?: readonly ServiceTrack[]
}

// Starts a project in a workspace, inside the caller's transaction. The student who
// fills in the form leads it. The project, its answers, the role and the log lines
// are saved together. The workspace's row is locked while its projects are counted,
// so two started at once never pass the plan's limit.
//
// `open` is the routes a project may take, and `now` the day the defence must
// be after. `linked` is for one that comes from another project, with the group of
// that one when the form shows the same name, whatever Academy lists by now.
export async function createProjectIn({
  ctx: { transaction, actor },
  input: { workspaceId, form },
  now = new Date(),
  open = openTracks,
  linked,
}: NewProject & {
  ctx: TransactionContext
  linked?: LinkedStart & { keptGroup?: TeamGroup }
}): Promise<{ project: Project; details: ProjectDetails }> {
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

  const { title, group, ...answers } = parsed.data
  const track = trackOf(answers)

  if (linked && track !== linked.track) {
    throw keepsItsRoute()
  }

  const workspace = await lockWorkspace(transaction, workspaceId)

  await assertRoomForProject(transaction, workspace, linked)

  const requestId = await nextNumber(transaction, sequences, "project", now)

  const [project] = await transaction
    .insert(projects)
    .values({ name: title, requestId, serviceTrack: track })
    .returning()

  const projectId = project!.id

  const details = {
    ...answers,
    ...(linked?.keptGroup ??
      (await groupStored(transaction, answers.teamKind, group))),
  }

  const [saved] = await transaction
    .insert(projectDetails)
    .values({ ...details, projectId, workspaceId })
    .returning()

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

  return { project: project!, details: saved! }
}

// The same in a transaction of its own.
export async function createProject({
  ctx: { database, actor },
  ...asked
}: NewProject & { ctx: ActionContext }): Promise<{ projectId: string }> {
  return database.transaction(async (transaction) => {
    const { project } = await createProjectIn({
      ctx: { transaction, actor },
      input: asked.input,
      now: asked.now,
      open: asked.open,
    })

    return { projectId: project.id }
  })
}
