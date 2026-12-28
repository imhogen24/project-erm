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
import { arrangedLine } from "./rdp-440"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([arrangedLine])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = arrangedLine.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample that decides where its line stands", () => {
  it("has P1 and P2 submitted and approved, and P6 passing with nobody signed", async () => {
    expect(await phases()).toEqual([
      { workbook: "03A", state: "approved" },
      { workbook: "03B", state: "approved" },
      { workbook: "03F", state: "open" },
    ])
    expect(
      await rowsFor(
        `SELECT workbook, decision FROM phase_submissions
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook`
      )
    ).toEqual([
      { workbook: "03A", decision: "approved" },
      { workbook: "03B", decision: "approved" },
    ])

    const [project] = await rowsFor<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'plant.lead@university.example'
       WHERE request_id = $1`
    )

    const { screens, checks, releases } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "03F" },
    })

    expect(screens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ toolId: "03F-P6.1", wrong: 0 }),
        expect.objectContaining({ toolId: "03F-P6.2", wrong: 0 }),
        expect.objectContaining({ toolId: "03F-P6.3", wrong: 0 }),
      ])
    )
    expect(
      checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual(
      expect.arrayContaining([
        ["CHK-01", "6 of 6, 268 m²", undefined],
        ["CHK-02", "0 with cross-traffic, 7 pairs", undefined],
        ["CHK-03", "5 of 5, lowest Layout B", undefined],
        ["CHK-04", "Layout B: U-Cell Zoned, 4.685", undefined],
        ["CHK-05", "4 of 4, largest error 2.39%", undefined],
        ["CHK-06", "3 of 4 meet 1,000 kg/hr, best 1,210", undefined],
      ])
    )
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual(
      expect.arrayContaining([
        ["REL-01", true],
        ["REL-02", true],
        ["REL-03", true],
        ["REL-04", true],
      ])
    )
    expect(
      await rowsFor(
        `SELECT role FROM phase_signatures
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND workbook = '03F'`
      )
    ).toEqual([])
  })

  it("is led by one student who holds the five roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'plant.lead@university.example'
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

    expect(first.at(-1)).toMatchObject([
      { limit: "target_throughput", value: 1000 },
    ])

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
