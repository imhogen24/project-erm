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
import { instructedLine } from "./rdp-451"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([instructedLine])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = instructedLine.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample that writes down how its line is run", () => {
  it("has P3 to P6 submitted and approved, and P7 passing with nobody signed", async () => {
    expect(await phases()).toEqual([
      { workbook: "03C", state: "approved" },
      { workbook: "03D", state: "approved" },
      { workbook: "03E", state: "approved" },
      { workbook: "03F", state: "approved" },
      { workbook: "03G", state: "open" },
    ])
    expect(
      await rowsFor(
        `SELECT workbook, decision FROM phase_submissions
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook`
      )
    ).toEqual([
      { workbook: "03C", decision: "approved" },
      { workbook: "03D", decision: "approved" },
      { workbook: "03E", decision: "approved" },
      { workbook: "03F", decision: "approved" },
    ])

    const [project] = await rowsFor<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'instructions.lead@university.example'
       WHERE request_id = $1`
    )

    const { screens, checks, releases } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "03G" },
    })

    expect(screens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ toolId: "03G-P7.1", wrong: 0 }),
        expect.objectContaining({ toolId: "03G-P7.2", wrong: 0 }),
        expect.objectContaining({ toolId: "03G-P7.3", wrong: 0 }),
      ])
    )
    expect(
      checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual(
      expect.arrayContaining([
        ["CHK-01", "5 of 5", undefined],
        ["CHK-02", "10 of 10, 45 min", undefined],
        ["CHK-03", "11 of 11, P5 limits 8 of 8", undefined],
        ["CHK-04", "6 of 6", undefined],
        ["CHK-05", "4 of 4", undefined],
        ["CHK-06", "5 of 5", undefined],
      ])
    )
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual(
      expect.arrayContaining([
        ["REL-01", true],
        ["REL-02", true],
        ["REL-03", true],
        ["REL-04", true],
        ["REL-05", true],
      ])
    )
    expect(
      await rowsFor(
        `SELECT role FROM phase_signatures
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND workbook = '03G'`
      )
    ).toEqual([])
  })

  it("is led by one student who holds the five roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'instructions.lead@university.example'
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
      await rowsFor(
        `SELECT project_limits.* FROM project_limits
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY "limit"`
      ),
    ]

    const first = await state()

    expect(first.at(-1)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ limit: "target_throughput", value: 1000 }),
      ])
    )

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
