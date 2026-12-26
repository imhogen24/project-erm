import type { ActionContext } from "@imhogen/engine/context"
import { companyRolesOf } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { personProfiles } from "@/db/schema"

// Whether the actor has filled in Set up your account. Being a member of a
// workspace does not count: they still fill it in. IMHOGEN's staff are never
// asked: they are neither a student nor a lecturer.
export async function isSetUp({
  ctx: { database, actor },
}: {
  ctx: ActionContext
}): Promise<boolean> {
  const [profile] = await database
    .select({ personId: personProfiles.personId })
    .from(personProfiles)
    .where(eq(personProfiles.personId, actor))

  return (
    profile !== undefined ||
    (await companyRolesOf(database, actor)).includes("IMHOGEN")
  )
}
