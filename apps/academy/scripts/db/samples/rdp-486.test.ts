import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { missingToSubmit } from "@/lib/phase-missing"
import { readPhase } from "@/server/phases/read-phase"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { GATE_PROJECT, gateLead, missingSample } from "./rdp-486"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([missingSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function missing() {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, GATE_PROJECT))

  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, gateLead.email))

  const of = { projectId: project!.id, workbook: "02A" } as const

  return missingToSubmit(
    of,
    await readPhase({ ctx: { database, actor: person!.id }, input: of })
  ).map(({ what, detail }) => [what, detail])
}

const REASONS = [
  [
    "P1.6 Master Design Spec",
    "1 answer missing: Master design specification, DS-004, Unit",
  ],
  ["1 check fails", "G-1.3 Zero TBD / missing values in the specification"],
  ["1 document is not ticked", "REL-03"],
  [
    "Nobody is AN Analysis & Simulation Engineer",
    "The project lead can give someone the role",
  ],
  ["1 signature no longer counts, as the work changed", "PL Project Lead"],
  ["1 signature is missing", "DE Design Lead"],
]

it("misses one thing of every kind, and still does when it is seeded again", async () => {
  expect(await missing()).toEqual(REASONS)

  await seed(testDatabaseUrl(), all)

  expect(await missing()).toEqual(REASONS)
})
