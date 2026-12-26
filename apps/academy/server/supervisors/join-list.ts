import type { Transaction } from "@imhogen/engine/audit"
import type { TransactionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, isNull } from "drizzle-orm"

import { supervisorListPeople } from "@/db/schema"
import type { QueuedEmail } from "@/server/email/queued-email"

import { addToList } from "./add-to-list"
import type { Decider } from "./decider"
import type { Group } from "./groups-of"
import { settleRequests } from "./settle-requests"

async function isOnList(
  database: Reader,
  { groupId, email }: { groupId: string; email: string }
) {
  const [entry] = await database
    .select({ id: supervisorListPeople.id })
    .from(supervisorListPeople)
    .where(
      and(
        eq(supervisorListPeople.groupId, groupId),
        eq(supervisorListPeople.email, email),
        isNull(supervisorListPeople.removedAt)
      )
    )

  return entry !== undefined
}

// The group whose list a supervisor joins once a contact confirms or chooses
// them. Nothing when IMHOGEN decides, and for someone on the list already, for
// whom there is nothing to ask and nothing to add.
export async function groupToJoin(
  transaction: Transaction,
  { as, group, email }: { as: Decider; group?: Group; email: string }
): Promise<Group | undefined> {
  return as === "contact" &&
    group &&
    !(await isOnList(transaction, { groupId: group.id, email }))
    ? group
    : undefined
}

// Puts a confirmed supervisor on a group's list, and settles the group's other
// requests that wait for them. The caller has the group locked and sends the
// emails once it is saved.
export async function joinList(
  ctx: TransactionContext,
  entry: Parameters<typeof addToList>[0]["input"],
  now: Date
): Promise<QueuedEmail[]> {
  await addToList({ ctx, input: entry, now })

  return settleRequests({
    ctx,
    input: { groupId: entry.groupId, email: entry.email },
    now,
  })
}
