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
import { controlledLine } from "./rdp-430"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([controlledLine])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = controlledLine.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample that decides how its line is controlled", () => {
  it("has P3 and P4 approved, and P5 filled in with nobody signed", async () => {
    expect(await phases()).toEqual([
      { workbook: "03C", state: "approved" },
      { workbook: "03D", state: "approved" },
      { workbook: "03E", state: "open" },
    ])

    const [project] = await rowsFor<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'controls.lead@university.example'
       WHERE request_id = $1`
    )

    const { screens, checks, releases } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "03E" },
    })

    expect(screens).toEqual([
      expect.objectContaining({ toolId: "03E-P5.1", wrong: 0 }),
      expect.objectContaining({ toolId: "03E-P5.2", wrong: 0 }),
      expect.objectContaining({ toolId: "03E-P5.3", wrong: 0 }),
      expect.objectContaining({ toolId: "03E-P5.4", wrong: 0 }),
    ])

    expect(checks.map(({ id, found, problem }) => [id, found, problem])).toEqual(
      [
        ["CHK-01", "8 of 8", undefined],
        ["CHK-02", "5 of 5", undefined],
        ["CHK-03", "12 of 12, 8 of 8 variables measured", undefined],
        ["CHK-04", "2 sheets, 10 of 10 machines", undefined],
        [
          "CHK-05",
          "4 do not match",
          "Named, but not in the index: IT-401 (INT-03, HAZ-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04).",
        ],
        ["CHK-06", "12 active, 40 spare", undefined],
        ["CHK-07", "0 left, 8 of 8 closed", undefined],
        ["CHK-08", "6 of 6 verified, 5 of 5 hazards covered", undefined],
      ]
    )
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
    ])
    expect(
      await rowsFor(
        `SELECT role FROM phase_signatures
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND workbook = '03E'`
      )
    ).toEqual([])
  })

  it("is led by one student who holds the five roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'controls.lead@university.example'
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
