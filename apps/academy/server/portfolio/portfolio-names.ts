import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  portfolioNames,
  studentRoles,
  type Role,
} from "@/db/schema"

import { changePortfolio } from "./change-portfolio"

type OwnName = {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}

// A person agrees that their name is on the page. It is always the signed-in person:
// nobody can agree for another one.
export async function showMyName({
  ctx,
  input: { projectId },
  now = new Date(),
}: OwnName): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "team" },
    async ({ transaction, actor }) => {
      const added = await transaction
        .insert(portfolioNames)
        .values({ projectId, personId: actor, agreedAt: now })
        .onConflictDoNothing()
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        added.map(() => ({
          field: "portfolio_name",
          oldValue: "hidden",
          newValue: "shown",
        }))
      )
    }
  )
}

// They take it off again, at any time, also a supervisor who is no longer confirmed.
// Nobody is told.
export async function hideMyName({
  ctx,
  input: { projectId },
  now = new Date(),
}: OwnName): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "named" },
    async ({ transaction, actor }) => {
      const removed = await transaction
        .delete(portfolioNames)
        .where(
          and(
            eq(portfolioNames.projectId, projectId),
            eq(portfolioNames.personId, actor)
          )
        )
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        removed.map(() => ({
          field: "portfolio_name",
          oldValue: "shown",
          newValue: "hidden",
        }))
      )
    }
  )
}

// The roles that can appear on the page, in the order people read them.
const shownRoles = [...studentRoles, "SUP"] as const satisfies Role[]

export type PagePerson = {
  id: string
  name: string
  roles: Role[]
  isSupervisor: boolean
  hasAgreed: boolean
}

// Everyone whose name could be on the page, and whether they agreed: the leader first,
// the other students by name, the supervisor last.
export async function peopleOfPage(
  database: Reader,
  projectId: string
): Promise<PagePerson[]> {
  const rows = await database
    .select({
      id: people.id,
      name: people.name,
      role: personProjectRoles.role,
      agreedAt: portfolioNames.agreedAt,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .leftJoin(
      portfolioNames,
      and(
        eq(portfolioNames.projectId, personProjectRoles.projectId),
        eq(portfolioNames.personId, personProjectRoles.personId)
      )
    )
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        inArray(personProjectRoles.role, [...shownRoles])
      )
    )
    .orderBy(asc(people.name), asc(people.id))

  const persons = [...Map.groupBy(rows, ({ id }) => id).values()].map(
    (held): PagePerson => {
      const { id, name, agreedAt } = held[0]!

      const roles = shownRoles.filter((role) =>
        held.some((row) => row.role === role)
      )

      return {
        id,
        name,
        roles,
        isSupervisor: roles.every((role) => role === "SUP"),
        hasAgreed: agreedAt !== null,
      }
    }
  )

  const placeOf = ({ roles, isSupervisor }: PagePerson) =>
    isSupervisor ? 2 : roles.includes("PL") ? 0 : 1

  return persons.toSorted((one, other) => placeOf(one) - placeOf(other))
}
