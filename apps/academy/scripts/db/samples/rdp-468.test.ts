import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects, workspaceLog, workspaceStandards } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { findStandards, isPlaceholder, standards } from "@/lib/standards"
import { readStandardsHere } from "@/server/standards/read-standards"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  LIBRARY_PROJECT,
  LIBRARY_WORKSPACE,
  ownStandardsSample,
  supervisor,
} from "./rdp-468"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([ownStandardsSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

// As its supervisor, who is on the project and not in the workspace.
async function readHere() {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, supervisor.email))

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, LIBRARY_PROJECT))

  return readStandardsHere({
    ctx: { database, actor: person!.id },
    input: { projectId: project!.id },
  })
}

it("has four entries, which its supervisor finds beside IMHOGEN's 31", async () => {
  const { name, entries } = await readHere()

  expect(name).toBe(LIBRARY_WORKSPACE)
  expect(entries.map(({ code, name: title }) => code ?? title)).toEqual([
    "ISO 12100",
    "WS-01",
    "BT-02",
    "Cassava moisture check",
  ])
  expect(entries.map(isPlaceholder)).toEqual([false, false, false, true])

  const both = [...entries, ...standards]

  expect(findStandards(both, "", "All")).toHaveLength(35)
  expect(findStandards(both, "", "Standards")).toHaveLength(19)
  expect(findStandards(both, "", "Methods")).toHaveLength(16)
  expect(findStandards(both, "iso12100", "All")).toHaveLength(2)
  expect(findStandards(both, "ws01", "All")).toHaveLength(1)
  expect(findStandards(both, "zzz", "All")).toEqual([])
})

it("keeps what the owner changed when it is seeded again", async () => {
  await database
    .update(workspaceStandards)
    .set({ usedFor: "Welds of the dryer" })
    .where(eq(workspaceStandards.code, "WS-01"))

  const lines = async () =>
    (await database.select({ id: workspaceLog.id }).from(workspaceLog)).length

  const before = await lines()

  await seed(testDatabaseUrl(), all)

  const { entries } = await readHere()

  expect(entries).toHaveLength(4)
  expect(entries.find(({ code }) => code === "WS-01")?.usedFor).toBe(
    "Welds of the dryer"
  )
  expect(await lines()).toBe(before)
})
