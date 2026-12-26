import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq, isNull } from "drizzle-orm"

import { people, supervisorListPeople, supervisorLog } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import {
  listPersonFields,
  type ListPersonFields,
} from "@/lib/supervisor-fields"
import { invalidInput } from "@/server/workspaces/workspace-errors"
import { sendQueued } from "@/server/email/queued-email"

import { addToList } from "./add-to-list"
import { isStudent } from "./is-student"
import { groupFor } from "./read-groups"
import { accountWith, lockGroup } from "./request-rows"
import { settleRequests } from "./settle-requests"
import {
  addsThemselvesToList,
  alreadyOnList,
  groupNotFound,
  isAStudent,
} from "./supervisor-errors"

// Puts a supervisor on a group's list, with its log line, and confirms the
// group's requests that wait for them, which tells the students who asked. The
// group's contacts and IMHOGEN's staff may, never for themselves, and never a
// student.
export async function addListPerson({
  ctx,
  input: { groupId, ...input },
}: {
  ctx: ActionContext
  input: ListPersonFields & { groupId: string }
}): Promise<void> {
  const { database, actor } = ctx

  const emails = await database.transaction(async (transaction) => {
    if (!isUuid(groupId)) {
      throw groupNotFound()
    }

    // Held before the check, so a contact removed at this moment adds nobody.
    await lockGroup(transaction, groupId)
    await groupFor(transaction, actor, groupId)

    const parsed = listPersonFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { email, phone } = parsed.data

    const [self] = await transaction
      .select({ email: people.email })
      .from(people)
      .where(eq(people.id, actor))

    if (inboxOf(self!.email) === inboxOf(email)) {
      throw addsThemselvesToList()
    }

    if (await isStudent(transaction, { email, phone })) {
      throw isAStudent()
    }

    const inside = { transaction, actor }

    if (
      !(await addToList({ ctx: inside, input: { ...parsed.data, groupId } }))
    ) {
      throw alreadyOnList()
    }

    return settleRequests({ ctx: inside, input: { groupId, email } })
  })

  await sendQueued(ctx, emails)
}

// Takes someone off a group's list, with its log line. The entry stays as
// history, and the teams they were confirmed for keep them. Removed already, by
// someone else a moment ago, nothing happens. The group's contacts and
// IMHOGEN's staff may.
export async function removeListPerson({
  ctx: { database, actor },
  input: { listPersonId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { listPersonId: string }
  now?: Date
}): Promise<void> {
  await database.transaction(async (transaction) => {
    const [entry] = isUuid(listPersonId)
      ? await transaction
          .select({ groupId: supervisorListPeople.groupId })
          .from(supervisorListPeople)
          .where(eq(supervisorListPeople.id, listPersonId))
      : []

    if (!entry) {
      throw groupNotFound()
    }

    const { groupId } = entry

    await lockGroup(transaction, groupId)
    await groupFor(transaction, actor, groupId)

    const [removed] = await transaction
      .update(supervisorListPeople)
      .set({ removedBy: actor, removedAt: now })
      .where(
        and(
          eq(supervisorListPeople.id, listPersonId),
          isNull(supervisorListPeople.removedAt)
        )
      )
      .returning()

    if (!removed) {
      return
    }

    const { id, name, email, phone, title } = removed

    await transaction.insert(supervisorLog).values({
      groupId,
      actorId: actor,
      action: "list_person_removed",
      personId: await accountWith(transaction, email),
      oldValue: { id, name, email, phone, title },
      createdAt: now,
    })
  })
}
