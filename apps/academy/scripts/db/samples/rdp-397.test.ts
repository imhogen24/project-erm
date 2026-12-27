import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import "@/lib/tools"
import { readPhase } from "@/server/phases/read-phase"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { layoutSample } from "./rdp-397"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

const all = withSamples([layoutSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = layoutSample.project

const one = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  one<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample in its third phase", () => {
  it("has two approved phases, and the third open with the sheet's five screens and checks", async () => {
    expect(await phases()).toEqual([
      { workbook: "02A", state: "approved" },
      { workbook: "02B", state: "approved" },
      { workbook: "02C", state: "open" },
    ])

    const [project] = await one<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'layout.lead@university.example'
       WHERE request_id = $1`
    )

    const { screens, checks, releases, signOffs, isComplete } = await readPhase(
      {
        ctx: { database, actor: project!.actor },
        input: { projectId: project!.id, workbook: "02C" },
      }
    )

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      ["02C-P5a.1-2", 0],
      ["02C-P5a.3-4", 0],
      ["02C-P5a.5", 0],
      ["02C-P5b.1-2", 0],
      ["02C-S02.3.3", 0],
    ])
    expect(
      checks.map(({ id, found, problem }) => [id, found, problem !== undefined])
    ).toEqual([
      ["G-3.1", "15 of 15", false],
      ["G-3.2", "6 of 6", false],
      ["G-3.3", "14 of 14", false],
      ["G-3.4", "8 of 8", false],
      ["G-3.5", "6 of 6 zones, 820 x 660 x 910 mm", false],
      ["G-3.6", "64.4 kg", false],
      ["G-3.7", "12 parts, GHS 4,280", true],
      ["G-3.8", "5 of 6 clean, 0 clashes", true],
      ["G-3.9", "4 of 5", true],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", false],
      ["REL-04", true],
    ])
    expect(signOffs.every(({ date }) => !date)).toBe(true)
    expect(isComplete).toBe(false)
  })

  it("is led by one student who holds the four roles", async () => {
    expect(
      await one(
        `SELECT role FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'layout.lead@university.example'
         ORDER BY role`
      )
    ).toEqual(["PL", "DE", "AN", "CA"].map((role) => ({ role })))
  })

  it("stays the same when it is seeded again", async () => {
    const state = async () => [
      await phases(),
      await one(
        `SELECT tool_id, payload, tool_records.updated_at FROM tool_records
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY tool_id`
      ),
      await one(
        `SELECT workbook, decision FROM phase_submissions
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook`
      ),
    ]

    const first = await state()

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
