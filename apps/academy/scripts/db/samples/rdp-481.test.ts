import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  DESIGN_BRIEF,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { readScreenSuggestions } from "@/server/ai-check/read-suggestions"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { checkedGrater } from "./rdp-481"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([checkedGrater])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function seen(toolId: string, email = "spec.lead@university.example") {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = $1 AND projects.request_id = 'IGA-2026-481'`,
    [email]
  )

  const { actor, id: projectId } = rows[0]!

  return readScreenSuggestions({
    ctx: { database, actor },
    input: { projectId, toolId },
  })
}

it("has four suggestions on its specification", async () => {
  const { waiting, mayDecide } = await seen(MASTER_SPEC)

  expect(mayDecide).toBe(true)
  expect(waiting).toMatchObject([
    { title: "Missing tolerance", where: "DS-006, Comparison", isNote: true },
    {
      title: "Missing unit",
      where: "DS-007, Unit",
      cells: [{ label: "Unit", now: "mm", was: "" }],
      why: "The requirement it comes from gives this height in mm.",
      quote: "<=1,150 mm",
    },
    {
      title: "Does not fit its source",
      cells: [{ now: "SR-009", was: "SR-012" }],
    },
    { title: "Not traced", isNote: true },
  ])
  expect(waiting[3]?.why).toContain(
    "No specification comes from 17 requirements"
  )
})

it("has one on each of three other screens", async () => {
  expect((await seen(DESIGN_BRIEF)).waiting).toMatchObject([
    {
      title: "Solution, not problem",
      where: "Gap Identified",
      cells: [
        { now: "Hand grating is too slow for the cooperative's harvest." },
      ],
    },
  ])
  expect((await seen(LIFE_PHASE_REQS)).waiting).toMatchObject([
    {
      title: "Vague word",
      isNote: true,
      why: '"Uniform" cannot be measured. Give a size or a range, with its unit.',
    },
  ])
  expect((await seen(SYSTEM_REQS)).waiting).toMatchObject([
    {
      title: "Not covered",
      why: "No requirement for: Information, Living.",
      quote: "",
    },
  ])
})

it("shows them to the supervisor, who decides nothing", async () => {
  const { waiting, mayDecide, sends } = await seen(
    MASTER_SPEC,
    "supervisor.cl3@university.example"
  )

  expect(waiting).toHaveLength(4)
  expect(mayDecide).toBe(false)
  expect(sends).toBeUndefined()
})

it("stays the same when it is seeded again", async () => {
  const first = await seen(MASTER_SPEC)

  await seed(testDatabaseUrl(), all)
  expect(await seen(MASTER_SPEC)).toEqual(first)
})
