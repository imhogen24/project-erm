import { eq } from "drizzle-orm"

import { personProjectRoles, type Role } from "@/db/schema"
import type { InboxRow } from "@/lib/inbox"
import type { createReviewWorld, Team } from "@/server/phases/testing"

import { readInbox } from "./read-inbox"

type World = Pick<
  ReturnType<typeof createReviewWorld>,
  "database" | "ctx" | "addPerson"
>

// What the tests of the inbox ask, in any of the worlds.
export function inboxOf({ database, ctx, addPerson }: World) {
  const read = (person: string, now?: Date) =>
    readInbox({ ctx: ctx(person), now })

  return {
    read,
    whats: async (person: string, now?: Date) =>
      (await read(person, now)).map(({ what }) => what),
    kinds: async (person: string) =>
      (await read(person)).map(({ kind }) => kind).toSorted(),

    async joinAs({ id }: Pick<Team, "id">, name: string, role: Role) {
      const person = await addPerson(name, `${crypto.randomUUID()}@x.example`)

      await database
        .insert(personProjectRoles)
        .values({ projectId: id, personId: person, role })

      return person
    },

    setStatus: ({ id }: Pick<Team, "id">, status: string) =>
      database.pool.query("UPDATE projects SET status = $2 WHERE id = $1", [
        id,
        status,
      ]),

    leave: (person: string) =>
      database
        .delete(personProjectRoles)
        .where(eq(personProjectRoles.personId, person)),

    // Their address is no longer confirmed, so they are not the confirmed supervisor.
    unconfirm: (person: string) =>
      database.pool.query(
        "UPDATE people SET email_verified = false WHERE id = $1",
        [person]
      ),
  }
}

// Without what only the database gives.
export const seen = ({
  what,
  path,
  text,
  from,
  since,
  due,
}: InboxRow): Partial<InboxRow> => ({ what, path, text, from, since, due })
