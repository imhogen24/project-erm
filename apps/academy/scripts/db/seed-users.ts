import { hashPassword } from "better-auth/crypto"
import { and, eq } from "drizzle-orm"

import { createDatabase, type Database } from "@/db"
import { assertLocal } from "@/db/local"
import { accounts, people } from "@/db/schema"

import { SEED_PASSWORD, seedPeople } from "./seed-data/people"

// Adds only what is missing, so a person already there keeps their name and
// the password they set.
async function addPerson(
  database: Database,
  person: { name: string; email: string },
  passwordHash: string
) {
  await database.transaction(async (transaction) => {
    // As sign-up makes them ("client": signed up by themselves), confirmed.
    await transaction
      .insert(people)
      .values({
        name: person.name,
        email: person.email,
        emailVerified: true,
        accountType: "client",
      })
      .onConflictDoNothing({ target: people.email })

    const [added] = await transaction
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, person.email))

    const personId = added!.id

    const [account] = await transaction
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.personId, personId),
          eq(accounts.providerId, "credential")
        )
      )

    if (!account) {
      await transaction.insert(accounts).values({
        personId,
        accountId: personId,
        providerId: "credential",
        password: passwordHash,
      })
    }
  })
}

// Puts the test accounts into a local database. Every step must be safe to run
// again, because `bun run dev:academy` runs this on each start.
export async function seed(url: string): Promise<void> {
  assertLocal(url, "seed")

  const database = createDatabase(url)

  try {
    const passwordHash = await hashPassword(SEED_PASSWORD)

    for (const person of seedPeople) {
      await addPerson(database, person, passwordHash)
    }
  } finally {
    await database.pool.end()
  }
}
