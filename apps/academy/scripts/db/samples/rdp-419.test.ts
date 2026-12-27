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
import { fieldStudy } from "./rdp-419"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([fieldStudy])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = fieldStudy.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

const signed = () =>
  rowsFor(
    `SELECT role FROM phase_signatures
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 AND workbook = '04B'`
  )

describe("the sample in its field investigation", () => {
  it("has the first phase approved, and the second complete with nobody signed", async () => {
    expect(await phases()).toEqual([
      { workbook: "04A", state: "approved" },
      { workbook: "04B", state: "open" },
    ])

    const [project] = await rowsFor<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'field.lead@university.example'
       WHERE request_id = $1`
    )

    const { checks, releases, isComplete } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "04B" },
    })

    expect(checks.map(({ found, problem }) => [found, problem])).toEqual([
      ["5 of 5 objectives, 4 of 4 protocols", undefined],
      ["5 of 5 sources, 4 of 4 limitations", undefined],
      ["5 valid, 0 expired", undefined],
      ["8 verified, 0 flags open, 0 estimates", undefined],
      ["5 of 5 parameters, 8 samples", undefined],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
      ["REL-05", true],
    ])
    expect(isComplete).toBe(true)
    expect(await signed()).toEqual([])
  })

  it("is led by one student who holds the four roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'field.lead@university.example'
         ORDER BY role::text`
      )
    ).toEqual(["AN", "DE", "PL", "TE"].map((role) => ({ role })))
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
