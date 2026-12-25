import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"

import { createDatabase, type Database } from "@/db"
import { assertLocal } from "@/db/local"
import { people, workspaces } from "@/db/schema"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

import { seededPeople, seededWorkspaces } from "./seed-data"

async function idOf(database: Database, email: string) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return person!.id
}

// A workspace is known by its name and who made it.
async function findOrCreateWorkspace(
  database: Database,
  owner: string,
  name: string
) {
  const [existing] = await database
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.name, name), eq(workspaces.createdBy, owner)))
    .limit(1)

  return (
    existing ??
    (await createWorkspace({
      ctx: { database, actor: owner },
      input: { name },
    }))
  )
}

// Puts the test people and their workspaces into a local database. They have
// no way to sign in yet: the issue that brings sign-up adds it here. Every
// step must be safe to run again, because `bun run dev` runs this on each start.
export async function seed(url: string): Promise<void> {
  assertLocal(url, "seed")

  const database = createDatabase(url)

  try {
    await database.insert(people).values(seededPeople).onConflictDoNothing()

    for (const { name, plan, owner, members } of seededWorkspaces) {
      const ownerId = await idOf(database, owner.email)

      const { id: workspaceId } = await findOrCreateWorkspace(
        database,
        ownerId,
        name
      )

      for (const member of members) {
        await addWorkspaceMember({
          ctx: { database, actor: ownerId },
          input: { workspaceId, personId: await idOf(database, member.email) },
        })
      }

      await setWorkspacePlan({
        ctx: { database, actor: systemActor },
        input: { workspaceId, plan, endsOn: null },
      })
    }
  } finally {
    await database.pool.end()
  }
}
