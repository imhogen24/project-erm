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
import { sizedLine } from "./rdp-426"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([sizedLine])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = sizedLine.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample that chooses its machines", () => {
  it("has P3 approved, and P4 complete with nobody signed", async () => {
    expect(await phases()).toEqual([
      { workbook: "03C", state: "approved" },
      { workbook: "03D", state: "open" },
    ])

    const [project] = await rowsFor<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'equipment.lead@university.example'
       WHERE request_id = $1`
    )

    const { checks, releases, isComplete } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "03D" },
    })

    expect(checks).toHaveLength(8)
    expect(checks.map(({ problem }) => problem)).toEqual(
      checks.map(() => undefined)
    )
    expect(releases).toHaveLength(4)
    expect(releases.every(({ isChecked }) => isChecked)).toBe(true)
    expect(isComplete).toBe(true)
    expect(
      await rowsFor(
        `SELECT role FROM phase_signatures
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND workbook = '03D'`
      )
    ).toEqual([])
  })

  it("is led by one student who holds the five roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'equipment.lead@university.example'
         ORDER BY role::text`
      )
    ).toEqual(["AN", "CA", "DE", "PL", "TE"].map((role) => ({ role })))
  })

  it("stays the same when it is seeded again", async () => {
    const state = async () => [
      await phases(),
      await rowsFor(
        `SELECT tool_id, payload, tool_records.updated_at FROM tool_records
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY tool_id`
      ),
      await rowsFor(
        `SELECT workbook, item, is_checked FROM phase_releases
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook, item`
      ),
    ]

    const first = await state()

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
