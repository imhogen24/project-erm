import { eq } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"

import { people } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readPublicQuotes } from "@/server/quotes/read-quotes"

import { withSamples } from "./all-samples"
import { finalApprovalSample } from "./samples/rdp-410"
import { seedQuotes } from "./seed-quotes"
import { seed } from "./seed-users"

const database = createTestDatabase()

async function idOf(email: string) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return person!.id
}

afterAll(async () => {
  await database.pool.end()
})

it("publishes two sample quotes, once each, and one leads to a shared portfolio page", async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([finalApprovalSample]))
  // As a second seed does.
  await seedQuotes(database, idOf)

  const quotes = await readPublicQuotes(database)

  expect(
    quotes.map(({ role, portfolioHref }) => [role, portfolioHref])
  ).toEqual([
    ["Student", "/p/sampgrater22"],
    ["Supervisor", undefined],
  ])

  for (const { institution } of quotes) {
    expect(institution).toMatch(/^Mechanical at /)
  }
}, 120_000)
