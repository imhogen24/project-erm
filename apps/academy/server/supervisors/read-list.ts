import type { ActionContext } from "@imhogen/engine/context"
import { matching } from "@imhogen/ui/lib/search-options"
import { and, asc, eq, isNull, sql } from "drizzle-orm"

import { people, supervisorListPeople } from "@/db/schema"
import { isUniversityEmail } from "@/lib/email-address"
import type { ListedPerson } from "@/lib/groups"

import { groupFor } from "./read-groups"

// The supervisors a group knows by name, or those whose name or email holds
// every word of `search`. For its contacts and IMHOGEN's staff; anyone else is
// answered as if the group did not exist.
export async function listPeopleOf({
  ctx: { database, actor },
  input: { groupId, search },
}: {
  ctx: ActionContext
  input: { groupId: string; search: string }
}): Promise<ListedPerson[]> {
  const { group } = await groupFor(database, actor, groupId)

  const listed = await database
    .select({
      id: supervisorListPeople.id,
      name: supervisorListPeople.name,
      email: supervisorListPeople.email,
      phone: supervisorListPeople.phone,
      title: supervisorListPeople.title,
      addedAt: supervisorListPeople.addedAt,
      addedBy: people.name,
    })
    .from(supervisorListPeople)
    .innerJoin(people, eq(people.id, supervisorListPeople.addedBy))
    .where(
      and(
        eq(supervisorListPeople.groupId, groupId),
        isNull(supervisorListPeople.removedAt)
      )
    )
    .orderBy(
      sql`lower(${supervisorListPeople.name})`,
      asc(supervisorListPeople.email)
    )

  return listed
    .filter(
      ({ name, email }) =>
        matching([{ value: email, label: name }], search).found.length > 0
    )
    .map((person) => ({
      ...person,
      isOtherEmail:
        group.kind === "department" &&
        !isUniversityEmail(person.email, group.emailDomains),
    }))
}
