import type { ActionContext } from "@imhogen/engine/context"

import { SUPERVISORS_PATH } from "@/lib/groups"
import { PROJECTS_PATH } from "@/lib/project-paths"
import { workspacePath } from "@/lib/workspace-path"
import { isStaff } from "@/server/staff/is-staff"
import { groupsOf } from "@/server/supervisors/groups-of"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"

// Where / leads: IMHOGEN's staff to the supervisors to confirm, anyone in a
// workspace to the one they joined first, a contact with none to the
// supervisors to confirm, and everyone else to their projects.
export async function startPathOf(ctx: ActionContext): Promise<string> {
  if (await isStaff(ctx.database, ctx.actor)) {
    return SUPERVISORS_PATH
  }

  const [first] = await listWorkspacesOf({ ctx })

  if (first) {
    return workspacePath(first.workspace.id)
  }

  return (await groupsOf(ctx.database, ctx.actor)).length > 0
    ? SUPERVISORS_PATH
    : PROJECTS_PATH
}
