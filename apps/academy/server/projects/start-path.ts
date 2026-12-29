import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { personProjectRoles } from "@/db/schema"
import { SUPERVISORS_PATH } from "@/lib/groups"
import {
  INVITATIONS_PATH,
  PROJECTS_PATH,
  SHARED_PATH,
} from "@/lib/project-paths"
import { VOUCHERS_PATH } from "@/lib/vouchers"
import { workspacePath } from "@/lib/workspace-path"
import {
  everInvitedAsClient,
  isClientAnywhere,
} from "@/server/clients/open-as-client"
import { countInvitations } from "@/server/projects/my-invitations"
import { isFinance, isStaff } from "@/server/staff/is-staff"
import { groupsOf } from "@/server/supervisors/groups-of"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"

async function hasProjectRole({ database, actor }: ActionContext) {
  const [role] = await database
    .select({ role: personProjectRoles.role })
    .from(personProjectRoles)
    .where(eq(personProjectRoles.personId, actor))
    .limit(1)

  return role !== undefined
}

// Where / leads: IMHOGEN's staff to the supervisors to confirm, anyone in a
// workspace to the one they joined first, a contact with none to the
// supervisors to confirm, somebody who is only finance staff to the vouchers,
// a client with no workspace, role or staff/contact work to Shared with me or
// Invitations, and everyone else to their projects.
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

  const onProject = await hasProjectRole(ctx)

  if (!onProject && (await isFinance(ctx.database, ctx.actor))) {
    return VOUCHERS_PATH
  }

  if (!onProject) {
    if (await isClientAnywhere(ctx.database, ctx.actor)) {
      return SHARED_PATH
    }

    if ((await countInvitations(ctx.database, ctx.actor, ["client"])) > 0) {
      return INVITATIONS_PATH
    }

    if (await everInvitedAsClient(ctx.database, ctx.actor)) {
      return SHARED_PATH
    }
  }

  return PROJECTS_PATH
}
