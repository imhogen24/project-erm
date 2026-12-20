import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"

import { people, personProjectRoles, type JsonObject } from "@/db/schema"
import type { Database } from "@/db"

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

// What D10.1 starts with: the project's Assigned Engineer selected, so the
// AE does not have to pick themselves.
export async function asBuiltStart(
  database: Pick<Database, "select">,
  projectId: string
): Promise<{ executingCadEngineer?: string }> {
  const [ae] = await database
    .select({ name: people.name })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        eq(personProjectRoles.role, "AE")
      )
    )
    .orderBy(asc(people.name))
    .limit(1)

  return ae ? { executingCadEngineer: ae.name } : {}
}

// What D10.1 shows that the system fills: the day the Lead Engineer signed.
export async function asBuiltValues(payload: JsonObject): Promise<JsonObject> {
  const signedOn = signedAt.parse(payload.leSignature)?.signedAt.slice(0, 10)

  return {
    ...(signedOn && { signedDate: signedOn }),
  }
}
