import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { asc, eq } from "drizzle-orm"

import { people, workspaces, type Workspace } from "@/db/schema"
import { accountDetailsFor, type AccountDetails } from "@/lib/account-details"
import { contactSetUpOf } from "@/server/supervisors/groups-of"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { savePersonDetails } from "./save-person-details"

// Saves who the actor is and makes their workspace, together or not at all
// (the sheet's S1-CHK-01: every required answer, and a confirmed email). Sent
// twice, even at the same moment, it makes one workspace and returns it both
// times. Returns nothing for someone set up without a workspace of their own.
//
// A contact, who confirms supervisors, gets no workspace, and a department's
// contact may not be a student. Whether they are one is read here, never taken
// from the form.
export async function setUpAccount({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: AccountDetails
}): Promise<Workspace | undefined> {
  return database.transaction(async (transaction) => {
    // Held until this is saved. Adding a contact holds it too, so nobody
    // becomes a department's contact at the moment they say Student.
    const [person] = await transaction
      .select({ emailVerified: people.emailVerified })
      .from(people)
      .where(eq(people.id, actor))
      .for("no key update")

    const contact = await contactSetUpOf(transaction, actor)
    const parsed = accountDetailsFor(contact).safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    if (!person?.emailVerified) {
      throw new EngineError("FORBIDDEN", "Confirm your email first.")
    }

    const { workspaceName, ...details } = parsed.data
    const ctx = { database: transaction, actor }

    if (await savePersonDetails({ ctx, input: details })) {
      return contact.isContact
        ? undefined
        : createWorkspace({ ctx, input: { name: workspaceName } })
    }

    const [made] = await transaction
      .select()
      .from(workspaces)
      .where(eq(workspaces.createdBy, actor))
      .orderBy(asc(workspaces.createdAt), asc(workspaces.id))
      .limit(1)

    return made
  })
}
