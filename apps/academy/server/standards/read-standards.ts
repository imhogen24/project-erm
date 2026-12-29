import type { ActionContext } from "@imhogen/engine/context"
import { people } from "@imhogen/engine/db/schema"
import { and, eq, exists, isNull } from "drizzle-orm"

import { workspaces, workspaceStandards } from "@/db/schema"
import { inLibraryOrder, type LibraryEntry } from "@/lib/own-standards"
import type { Standard } from "@/lib/standards"
import { openProject } from "@/server/projects/with-project"
import { withWorkspace } from "@/server/workspaces/with-workspace"

type Reader = ActionContext["database"]

// The entries of one library that were not removed.
export const inLibrary = (workspaceId: string) =>
  and(
    eq(workspaceStandards.workspaceId, workspaceId),
    isNull(workspaceStandards.removedAt)
  )

// A workspace's own entries for its page, which only its members open.
export async function listStandards({
  ctx,
  input: { workspaceId },
}: {
  ctx: ActionContext
  input: { workspaceId: string }
}): Promise<LibraryEntry[]> {
  await withWorkspace({ ctx, input: { workspaceId } })

  const entries = await ctx.database
    .select({
      id: workspaceStandards.id,
      kind: workspaceStandards.kind,
      code: workspaceStandards.code,
      name: workspaceStandards.name,
      usedFor: workspaceStandards.usedFor,
      text: workspaceStandards.text,
      changedAt: workspaceStandards.changedAt,
      changedBy: people.name,
    })
    .from(workspaceStandards)
    .innerJoin(people, eq(people.id, workspaceStandards.changedBy))
    .where(inLibrary(workspaceId))

  return inLibraryOrder(entries)
}

// The name of a workspace that has entries of its own, for every page of it and of its
// projects. It asks for no list, as it runs on each of them.
export async function nameWithStandards(
  database: Reader,
  workspaceId: string
): Promise<string | undefined> {
  const [found] = await database
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(
      and(
        eq(workspaces.id, workspaceId),
        exists(
          database
            .select({ id: workspaceStandards.id })
            .from(workspaceStandards)
            .where(inLibrary(workspaceId))
        )
      )
    )

  return found?.name
}

type Here = { projectId: string } | { workspaceId: string }

// The workspace of the open page, once its gate let the person in.
async function workspaceHere(ctx: ActionContext, here: Here) {
  if ("projectId" in here) {
    const { details } = await openProject({ ctx, input: here })

    return details.workspaceId
  }

  const { workspace } = await withWorkspace({ ctx, input: here })

  return workspace.id
}

// The own entries for the page that is open: those of the workspace a project sits in,
// for anyone with a role on the project, or of a workspace, for its members. Whatever
// other workspaces the person is in, they get no other entry.
export async function readStandardsHere({
  ctx,
  input,
}: {
  ctx: ActionContext
  input: Here
}): Promise<{ name: string; entries: Standard[] }> {
  const workspaceId = await workspaceHere(ctx, input)

  const [workspace] = await ctx.database
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  const { name } = workspace!

  const rows = await ctx.database
    .select({
      id: workspaceStandards.id,
      kind: workspaceStandards.kind,
      code: workspaceStandards.code,
      name: workspaceStandards.name,
      usedFor: workspaceStandards.usedFor,
      text: workspaceStandards.text,
    })
    .from(workspaceStandards)
    .where(inLibrary(workspaceId))

  return {
    name,
    entries: inLibraryOrder(rows).map(({ id, code, text, ...row }) => ({
      ...row,
      key: id,
      code: code ?? undefined,
      text: text ?? undefined,
      workspace: name,
    })),
  }
}
