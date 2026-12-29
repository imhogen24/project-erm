import { readFile } from "node:fs/promises"
import path from "node:path"

import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { screenData } from "@/lib/screen-data"
import { LIFE_PHASE_ANALYSIS, MASTER_SPEC } from "@/lib/tool-id"
import { checkImport } from "@/server/data/import-screen"
import { screenDataFile } from "@/server/data/screen-data"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { importedPeeler } from "./rdp-463"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([importedPeeler]))
})

afterAll(async () => {
  await database.pool.end()
})

async function selina() {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = 'import.lead@university.example'
     AND projects.request_id = 'IGA-2026-463'`
  )

  const { actor, id: projectId } = rows[0]!

  return { ctx: { database, actor }, projectId }
}

const fileNamed = (name: string) =>
  readFile(path.join(import.meta.dirname, "rdp-463-files", name), "utf8")

async function check(content: string) {
  const { ctx, projectId } = await selina()

  return checkImport({
    ctx,
    input: { projectId, toolId: MASTER_SPEC, content },
  })
}

it("has its specifications, and one screen nobody has started", async () => {
  const { projectId } = await selina()

  expect(await currentRecordId(database, projectId, MASTER_SPEC)).toBeDefined()
  expect(
    await currentRecordId(database, projectId, LIFE_PHASE_ANALYSIS)
  ).toBeUndefined()
})

it("takes the good file as three changes", async () => {
  const content = await fileNamed("good-specs.json")

  expect(() => screenData.parse(JSON.parse(content))).not.toThrow()
  expect(await check(content)).toMatchObject({
    status: "checked",
    toCorrect: [],
    notTaken: [],
    changes: [
      {
        label: "Master design specification",
        changes: [
          {
            name: "DS-001",
            cells: [{ label: "Target Value", now: "180", was: "150" }],
          },
          { name: "DS-018", note: "Removed" },
          {
            name: "DS-022",
            note: "New row",
            cells: expect.arrayContaining([
              expect.objectContaining({
                now: "Clearance under the mash chute",
              }),
              expect.objectContaining({ now: "SR-003" }),
            ]),
          },
        ],
      },
    ],
  })
})

it("names the one answer to correct in the other file", async () => {
  expect(await check(await fileNamed("wrong-specs.json"))).toMatchObject({
    status: "checked",
    toCorrect: [{ answer: "Master design specification, DS-002, F/S/W" }],
    changes: [],
  })
})

it("would change nothing with its own export", async () => {
  const { ctx, projectId } = await selina()
  const recordId = (await currentRecordId(database, projectId, MASTER_SPEC))!
  const { content } = await screenDataFile({ ctx, input: { recordId } })

  expect(await check(content.toString("utf8"))).toMatchObject({
    toCorrect: [],
    changes: [],
    notTaken: [],
  })
})
