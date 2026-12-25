import type { ActionContext } from "@imhogen/engine/context"
import { z } from "zod"

import {
  workspaceLog,
  workspaceMembers,
  workspaces,
  type Workspace,
} from "@/db/schema"

import { invalidInput } from "./workspace-errors"

const inputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the workspace a name.")
    .max(80, "A workspace name is at most 80 characters."),
})

// Whoever makes a workspace owns it. It starts on Academy Free. The workspace,
// its owner and its log line are saved together or not at all, and nobody is
// notified.
export async function createWorkspace({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: { name: string }
}): Promise<Workspace> {
  const parsed = inputSchema.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { name } = parsed.data

  return database.transaction(async (transaction) => {
    const [workspace] = await transaction
      .insert(workspaces)
      .values({ name, createdBy: actor })
      .returning()

    await transaction
      .insert(workspaceMembers)
      .values({ workspaceId: workspace!.id, personId: actor, role: "owner" })

    await transaction.insert(workspaceLog).values({
      workspaceId: workspace!.id,
      actorId: actor,
      action: "created",
      newValue: { name, plan: workspace!.plan },
    })

    return workspace!
  })
}
