import type { Transaction } from "@imhogen/engine/audit"
import { and, eq } from "drizzle-orm"

import { workspaceMembers } from "@/db/schema"

// Holds a person's membership of a workspace until the transaction ends, and
// returns it, or nothing for someone who is not in it. Everything that ends a
// membership, or gives a role that rests on one, holds it first: otherwise two
// changes at the same moment each see the workspace as it was before the other.
export async function holdMember(
  transaction: Transaction,
  { workspaceId, personId }: { workspaceId: string; personId: string }
) {
  const [member] = await transaction
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.personId, personId)
      )
    )
    .for("update")

  return member
}
