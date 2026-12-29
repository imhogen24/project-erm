import { afterAll, beforeAll, expect, it, vi } from "vitest"

import type { Role } from "@/db/schema"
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
import { readScreenAi } from "@/server/ai-check/read-box"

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

async function seen(
  toolId: string,
  email = "spec.lead@university.example",
  role: Role = "PL"
) {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = $1 AND projects.request_id = 'IGA-2026-481'`,
    [email]
  )

  const { actor, id: projectId } = rows[0]!

  return readScreenAi(database, {
    projectId,
    toolId,
    actor,
    roles: [role],
    isPhaseOpen: true,
    isProjectActive: true,
  })
}

it("has four suggestions on its specification", async () => {
  const { stored, mayDecide } = await seen(MASTER_SPEC)

  expect(mayDecide).toBe(true)
  expect(stored).toMatchObject([
    {
      title: "Missing tolerance",
      entryKind: "note",
      place: { rowId: "DS-006", column: "comparison" },
    },
    {
      title: "Missing unit",
      place: { rowId: "DS-007", column: "unit" },
      entryKind: "proposal",
      proposal: { cells: { unit: "mm" }, held: { unit: "" } },
      why: "The requirement it comes from gives this height in mm.",
      quote: "<=1,150 mm",
    },
    {
      title: "Does not fit its source",
      proposal: { cells: { sources: "SR-009" }, held: { sources: "SR-012" } },
    },
    { title: "Not traced", entryKind: "note" },
  ])
  expect(stored[3]).toMatchObject({
    why: expect.stringContaining("No specification comes from 17 requirements"),
  })
})

it("has one on each of three other screens", async () => {
  expect((await seen(DESIGN_BRIEF)).stored).toMatchObject([
    {
      title: "Solution, not problem",
      place: { type: "table", field: "gapIdentified" },
      proposal: {
        cells: {
          gapIdentified:
            "Hand grating is too slow for the cooperative's harvest.",
        },
        columns: [{ key: "gapIdentified" }],
      },
    },
  ])
  expect((await seen(LIFE_PHASE_REQS)).stored).toMatchObject([
    {
      title: "Vague word",
      entryKind: "note",
      why: '"Uniform" cannot be measured. Give a size or a range, with its unit.',
    },
  ])
  expect((await seen(SYSTEM_REQS)).stored).toMatchObject([
    {
      title: "Not covered",
      why: "No requirement for: Information, Living.",
      quote: "",
    },
  ])
})

it("shows them to the supervisor, who decides nothing", async () => {
  const { stored, mayDecide, mayAsk } = await seen(
    MASTER_SPEC,
    "supervisor.cl3@university.example",
    "SUP"
  )

  expect(stored).toHaveLength(4)
  expect(mayDecide).toBe(false)
  expect(mayAsk).toBe(false)
})

it("stays the same when it is seeded again", async () => {
  const first = await seen(MASTER_SPEC)

  await seed(testDatabaseUrl(), all)
  expect(await seen(MASTER_SPEC)).toEqual(first)
})
