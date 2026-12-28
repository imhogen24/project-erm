import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { eq } from "drizzle-orm"

import { people, type Workspace } from "@/db/schema"
import { workspaceDetails, type WorkspaceDetails } from "@/lib/account-details"
import { isAnyStaff } from "@/server/staff/is-staff"
import { groupsOf } from "@/server/supervisors/groups-of"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { isSetUp } from "./is-set-up"

// Makes the workspace of someone who set up their account without one, such as
// a contact who was removed since. Someone in a workspace already gets the one
// they joined first, so sent twice, even at the same moment, it makes one.
// Returns nothing for a contact, IMHOGEN's staff or finance staff, who need none.
export async function createFirstWorkspace({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: WorkspaceDetails
}): Promise<Workspace | undefined> {
  const parsed = workspaceDetails.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  return database.transaction(async (transaction) => {
    // Held until this is saved, as in setUpAccount. Adding a contact holds it
    // too.
    await transaction
      .select({ id: people.id })
      .from(people)
      .where(eq(people.id, actor))
      .for("no key update")

    const ctx = { database: transaction, actor }

    if (!(await isSetUp({ ctx }))) {
      throw new EngineError("FORBIDDEN", "Set up your account first.")
    }

    const [first] = await listWorkspacesOf({ ctx })

    if (first) {
      return first.workspace
    }

    const isContact = (await groupsOf(transaction, actor)).length > 0

    return isContact || (await isAnyStaff(transaction, actor))
      ? undefined
      : createWorkspace({ ctx, input: { name: parsed.data.workspaceName } })
  })
}
