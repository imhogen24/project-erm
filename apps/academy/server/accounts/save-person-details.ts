import type { ActionContext } from "@imhogen/engine/context"

import { personProfiles } from "@/db/schema"
import { personDetails, type PersonDetails } from "@/lib/account-details"
import { invalidInput } from "@/server/workspaces/workspace-errors"

// Saves who the actor is, once: details already there stay as they are. Returns
// whether these were saved. It makes no workspace. Called inside a transaction,
// a second save at the same moment waits here for the first to finish.
export async function savePersonDetails({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: PersonDetails
}): Promise<boolean> {
  const parsed = personDetails.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const saved = await database
    .insert(personProfiles)
    .values({ ...parsed.data, personId: actor })
    .onConflictDoNothing()
    .returning({ personId: personProfiles.personId })

  return saved.length > 0
}
