import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { matching } from "@imhogen/ui/lib/search-options"
import { and, asc, count, eq, isNull, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { people, supervisorContacts, supervisorGroups } from "@/db/schema"
import type { ContactPosition } from "@/db/supervisor-lists"
import { groupName } from "@/lib/groups"
import { isStaff } from "@/server/staff/is-staff"

import { groupsOf, type Group } from "./groups-of"
import { groupNotFound } from "./supervisor-errors"

export type ListedGroup = Group & { contacts: number }

// Only IMHOGEN's staff see every group, and only they change one. Anyone else
// is answered as if there were nothing here.
export async function requireStaff(database: Reader, actor: string) {
  if (!(await isStaff(database, actor))) {
    throw groupNotFound()
  }
}

// Every department and association by name, or those whose name or university
// holds every word of `search`.
export async function listGroups({
  ctx: { database, actor },
  input: { search },
}: {
  ctx: ActionContext
  input: { search: string }
}): Promise<{ departments: ListedGroup[]; associations: ListedGroup[] }> {
  await requireStaff(database, actor)

  const rows = await database
    .select({ group: supervisorGroups, contacts: count(supervisorContacts.id) })
    .from(supervisorGroups)
    .leftJoin(
      supervisorContacts,
      and(
        eq(supervisorContacts.groupId, supervisorGroups.id),
        isNull(supervisorContacts.removedAt)
      )
    )
    .groupBy(supervisorGroups.id)
    .orderBy(
      sql`lower(${supervisorGroups.university})`,
      asc(supervisorGroups.department),
      sql`lower(${supervisorGroups.name})`
    )

  const groups = rows
    .map(({ group, contacts }) => ({ ...group, contacts }))
    .filter((group) => {
      const name = groupName(group)
      const option = { value: `${name} ${group.university ?? ""}`, label: name }

      return matching([option], search).found.length > 0
    })

  return {
    departments: groups.filter(({ kind }) => kind === "department"),
    associations: groups.filter(({ kind }) => kind === "association"),
  }
}

// The group, for one of its contacts or IMHOGEN's staff, and which of the two
// asks. Anyone else is answered as if it did not exist.
export async function groupFor(
  database: Reader,
  actor: string,
  groupId: string
): Promise<{ group: Group; asStaff: boolean }> {
  // The id comes from the address, so it can be any text.
  if (!isUuid(groupId)) {
    throw groupNotFound()
  }

  const asStaff = await isStaff(database, actor)

  const [group] = asStaff
    ? await database
        .select()
        .from(supervisorGroups)
        .where(eq(supervisorGroups.id, groupId))
    : (await groupsOf(database, actor)).filter(({ id }) => id === groupId)

  if (!group) {
    throw groupNotFound()
  }

  return { group, asStaff }
}

export type OpenedContact = {
  id: string
  name: string
  email: string
  position: ContactPosition
  hasAccount: boolean
  addedAt: Date
  addedBy: string
  // Left out for a contact: only IMHOGEN's staff see it.
  howChecked?: string
}

// One group with its contacts, for IMHOGEN's staff, who may change both, and for
// its own contacts, who only read them. Its list of supervisors, which both
// change, is listPeopleOf (read-list.ts).
export async function openGroup({
  ctx: { database, actor },
  input: { groupId },
}: {
  ctx: ActionContext
  input: { groupId: string }
}): Promise<{ group: Group; canChange: boolean; contacts: OpenedContact[] }> {
  const { group, asStaff: canChange } = await groupFor(database, actor, groupId)
  const adder = alias(people, "adder")

  const rows = await database
    .select({
      id: supervisorContacts.id,
      name: supervisorContacts.name,
      email: supervisorContacts.email,
      position: supervisorContacts.position,
      personId: people.id,
      addedAt: supervisorContacts.addedAt,
      addedBy: adder.name,
      howChecked: supervisorContacts.howChecked,
    })
    .from(supervisorContacts)
    .innerJoin(adder, eq(adder.id, supervisorContacts.addedBy))
    .leftJoin(
      people,
      and(
        sql`lower(${people.email}) = ${supervisorContacts.email}`,
        eq(people.emailVerified, true)
      )
    )
    .where(
      and(
        eq(supervisorContacts.groupId, groupId),
        isNull(supervisorContacts.removedAt)
      )
    )
    .orderBy(asc(supervisorContacts.addedAt), asc(supervisorContacts.id))

  return {
    group,
    canChange,
    contacts: rows.map(({ personId, howChecked, ...contact }) => ({
      ...contact,
      hasAccount: personId !== null,
      ...(canChange && { howChecked }),
    })),
  }
}
