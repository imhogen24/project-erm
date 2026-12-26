import type { TransactionContext } from "@imhogen/engine/context"

import { supervisorListPeople, supervisorLog } from "@/db/schema"

import { accountWith } from "./request-rows"

// Puts a person on a group's list, with its log line. Someone on it already
// keeps their entry, and nothing is saved. Returns whether they were added.
// Afterwards, settle the group's waiting requests for the same email
// (settleRequests).
//
// It takes the values as they are stored, and does not check that the actor may
// change the list: whoever calls it does both.
export async function addToList({
  ctx: { transaction, actor },
  input: { groupId, name, email, phone, title },
  now = new Date(),
}: {
  ctx: TransactionContext
  input: {
    groupId: string
    name: string
    email: string
    phone?: string | null
    title: string
  }
  now?: Date
}): Promise<boolean> {
  const [added] = await transaction
    .insert(supervisorListPeople)
    .values({
      groupId,
      name,
      email,
      phone,
      title,
      addedBy: actor,
      addedAt: now,
    })
    .onConflictDoNothing()
    .returning()

  if (!added) {
    return false
  }

  await transaction.insert(supervisorLog).values({
    groupId,
    actorId: actor,
    action: "list_person_added",
    personId: await accountWith(transaction, email),
    newValue: { id: added.id, name, email, phone: added.phone, title },
    createdAt: now,
  })

  return true
}
