import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, eq, ne } from "drizzle-orm"

import {
  people,
  systemPerson,
  workspaceLog,
  workspaceMembers,
  workspaces,
} from "@/db/schema"

import { workspacePath } from "@/lib/workspace-path"

import { holdMember } from "./hold-member"
import { workspaceNotFound } from "./workspace-errors"

// Adds a person as a member and tells them, unless they added themselves, as
// when they accept an invitation. Someone who is in the workspace already
// keeps their role, and nothing is saved or sent again.
//
// It does not check that the actor may add people: whoever calls it does,
// with an invitation or withWorkspace. Never pass it a request as it came.
export async function addWorkspaceMember({
  ctx: { database, actor },
  input: { workspaceId, personId },
}: {
  ctx: ActionContext
  input: { workspaceId: string; personId: string }
}): Promise<void> {
  await database.transaction(async (transaction) => {
    const [workspace] = await transaction
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))

    if (!workspace) {
      throw workspaceNotFound()
    }

    const [person] = await transaction
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.id, personId), ne(people.id, systemPerson.id)))

    if (!person) {
      throw new EngineError("NOT_FOUND", "There is no such person to add.")
    }

    const add = () =>
      transaction
        .insert(workspaceMembers)
        .values({ workspaceId, personId, role: "member" })
        .onConflictDoNothing()
        .returning({ personId: workspaceMembers.personId })

    if ((await add()).length === 0) {
      // In it already, and held, so nobody takes them out before this is saved.
      if (await holdMember(transaction, { workspaceId, personId })) {
        return
      }

      // Taken out at this very moment, so they are added after all.
      await add()
    }

    await transaction.insert(workspaceLog).values({
      workspaceId,
      actorId: actor,
      action: "member_added",
      personId,
      newValue: { role: "member" },
    })

    if (personId !== actor) {
      await notify(transaction, {
        personIds: [personId],
        kind: "added_to_workspace",
        title: `You were added to ${workspace.name}`,
        path: workspacePath(workspaceId),
      })
    }
  })
}
