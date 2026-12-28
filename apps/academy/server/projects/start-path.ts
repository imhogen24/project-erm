import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { personProjectRoles } from "@/db/schema"
import { SUPERVISORS_PATH } from "@/lib/groups"
import { PROJECTS_PATH } from "@/lib/project-paths"
import { VOUCHERS_PATH } from "@/lib/vouchers"
import { workspacePath } from "@/lib/workspace-path"
import { isFinance, isStaff } from "@/server/staff/is-staff"
import { groupsOf } from "@/server/supervisors/groups-of"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"

// Whether they are finance staff and on no project.
async function isOnlyFinance({ database, actor }: ActionContext) {
  if (!(await isFinance(database, actor))) {
    return false
  }

  const [role] = await database
    .select({ role: personProjectRoles.role })
    .from(personProjectRoles)
    .where(eq(personProjectRoles.personId, actor))
    .limit(1)

  return role === undefined
}

// Where / leads: IMHOGEN's staff to the supervisors to confirm, anyone in a
// workspace to the one they joined first, a contact with none to the
// supervisors to confirm, somebody who is only finance staff to the vouchers, and
// everyone else to their projects.
export async function startPathOf(ctx: ActionContext): Promise<string> {
  if (await isStaff(ctx.database, ctx.actor)) {
    return SUPERVISORS_PATH
  }

  const [first] = await listWorkspacesOf({ ctx })

  if (first) {
    return workspacePath(first.workspace.id)
  }

  if ((await groupsOf(ctx.database, ctx.actor)).length > 0) {
    return SUPERVISORS_PATH
  }

  return (await isOnlyFinance(ctx)) ? VOUCHERS_PATH : PROJECTS_PATH
}
