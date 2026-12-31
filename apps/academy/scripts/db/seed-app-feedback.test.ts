import { seedFiles } from "@imhogen/engine/files/storage"
import { asc, eq, isNull } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"

import { appFeedback, files, people } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

import { withSamples } from "./all-samples"
import { seed } from "./seed-users"

const database = createTestDatabase()

afterAll(async () => {
  await database.pool.end()
})

it("has a new one with a screenshot that opens, a reviewed one and one that allows a quote, once each", async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([]))
  await seed(testDatabaseUrl(), withSamples([]))

  const rows = await database
    .select({
      email: people.email,
      reviewedAt: appFeedback.reviewedAt,
      allowsQuote: appFeedback.allowsQuote,
      key: files.key,
    })
    .from(appFeedback)
    .innerJoin(people, eq(people.id, appFeedback.personId))
    .leftJoin(files, eq(files.id, appFeedback.fileId))
    // The published ones are those of seed-quotes.ts.
    .where(isNull(appFeedback.quote))
    .orderBy(asc(people.email))

  expect(rows).toEqual([
    {
      email: "department.contact@university.example",
      reviewedAt: null,
      allowsQuote: true,
      key: null,
    },
    {
      email: "student.lead@university.example",
      reviewedAt: null,
      allowsQuote: false,
      key: expect.any(String),
    },
    {
      email: "supervisor.cl3@university.example",
      reviewedAt: expect.any(Date),
      allowsQuote: false,
      key: null,
    },
  ])
  expect((await seedFiles.read(rows[1]!.key!)).length).toBeGreaterThan(1000)
}, 120_000)
