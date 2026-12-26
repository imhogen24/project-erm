import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { supervisorGroups, supervisorLog, type JsonValue } from "@/db/schema"
import type { SupervisorGroupKind } from "@/db/supervisor-lists"
import { groupFields, type GroupFields } from "@/lib/group-fields"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import type { Group } from "./groups-of"
import { requireStaff } from "./read-groups"
import { lockGroup } from "./request-rows"
import {
  associationListed,
  departmentListed,
  groupNotFound,
} from "./supervisor-errors"

const databaseError = z.object({ code: z.string() })

// Postgres's unique violation, on the error or on the query error wrapping it.
const isDuplicate = (error: Error) =>
  [error, error.cause].some(
    (each) => databaseError.safeParse(each).data?.code === "23505"
  )

// Runs a change the database refuses when the same department or association is
// there already, in any case, even when two people add it at once.
async function unlessListed<T>(
  kind: SupervisorGroupKind,
  save: () => Promise<T>
): Promise<T> {
  try {
    return await save()
  } catch (error) {
    if (error instanceof Error && isDuplicate(error)) {
      throw kind === "department" ? departmentListed() : associationListed()
    }

    throw error
  }
}

function fieldsOf(input: GroupFields) {
  const parsed = groupFields.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  return parsed.data
}

const logged = (group: Group): JsonValue =>
  group.kind === "department"
    ? {
        kind: group.kind,
        university: group.university,
        department: group.department,
        emailDomains: group.emailDomains,
      }
    : { kind: group.kind, name: group.name }

// Adds a department or an association, with its log line. Only IMHOGEN's staff
// may.
export async function addGroup({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: GroupFields
}): Promise<Group> {
  await requireStaff(database, actor)

  const fields = fieldsOf(input)

  return unlessListed(fields.kind, () =>
    database.transaction(async (transaction) => {
      const [added] = await transaction
        .insert(supervisorGroups)
        .values({ ...fields, createdBy: actor })
        .returning()

      await transaction.insert(supervisorLog).values({
        groupId: added!.id,
        actorId: actor,
        action: "group_added",
        newValue: logged(added!),
      })

      return added!
    })
  )
}

// Changes one, with its log line. Saved with nothing changed, it writes none. A
// department never becomes an association, or the other way round.
export async function changeGroup({
  ctx: { database, actor },
  input: { groupId, ...input },
}: {
  ctx: ActionContext
  input: GroupFields & { groupId: string }
}): Promise<void> {
  await requireStaff(database, actor)

  if (!isUuid(groupId)) {
    throw groupNotFound()
  }

  const { kind, ...fields } = fieldsOf(input)

  await unlessListed(kind, () =>
    database.transaction(async (transaction) => {
      const before = await lockGroup(transaction, groupId)

      if (before?.kind !== kind) {
        throw groupNotFound()
      }

      const [after] = await transaction
        .update(supervisorGroups)
        .set(fields)
        .where(eq(supervisorGroups.id, groupId))
        .returning()

      const [oldValue, newValue] = [logged(before), logged(after!)]

      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        await transaction.insert(supervisorLog).values({
          groupId,
          actorId: actor,
          action: "group_changed",
          oldValue,
          newValue,
        })
      }
    })
  )
}
