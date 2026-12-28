import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projectPhases, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { LINKED_FEE_PROJECT, linkedFeeSample } from "./rdp-448"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([linkedFeeSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function made() {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, LINKED_FEE_PROJECT))

  const phases = await database
    .select()
    .from(projectPhases)
    .where(eq(projectPhases.projectId, project!.id))

  return {
    project: project!,
    states: Object.fromEntries(
      phases.map(({ workbook, state }) => [workbook, state])
    ),
  }
}

const feeFor = async (email: string) => {
  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, email))

  return readClosingFee({
    ctx: { database, actor: person!.id },
    input: { projectId: (await made()).project.id },
  })
}

it("is research in its last phase that may pay for a linked design too", async () => {
  const { "04H": last, ...earlier } = (await made()).states

  expect(last).toBe("open")
  expect(new Set(Object.values(earlier))).toEqual(new Set(["approved"]))
  expect(await feeFor("fee.research@university.example")).toMatchObject({
    state: "not_paid",
    mayStart: true,
    questions: { bought: ["project", "research_with_design"], students: 2 },
  })
  expect(await feeFor("fee.partner@university.example")).toMatchObject({
    mayStart: false,
    mayPay: false,
  })
})

it("changes nothing when it is seeded again", async () => {
  const before = await made()

  await seed(testDatabaseUrl(), all)
  expect(await made()).toEqual(before)
})
