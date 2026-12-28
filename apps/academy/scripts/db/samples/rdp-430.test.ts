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

    expect(screens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ toolId: "03E-P5.1", wrong: 0 }),
        expect.objectContaining({ toolId: "03E-P5.2", wrong: 0 }),
      ])
    )

    // Later screens of the phase add their own.
    expect(
      checks
        .filter(({ id }) => /^CHK-0[1-6]$/.test(id))
        .map(({ found, problem }) => [found, problem])
    ).toEqual([
      ["8 of 8", undefined],
      ["5 of 5", undefined],
      ["12 of 12, 8 of 8 variables measured", undefined],
      ["2 sheets, 10 of 10 machines", undefined],
      [
        "4 do not match",
        "Named, but not in the index: IT-401 (INT-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04).",
      ],
      ["12 active, 40 spare", undefined],
    ])
    expect(
      releases
        .filter(({ id }) => /^REL-0[1-3]$/.test(id))
        .map(({ isChecked }) => isChecked)
    ).toEqual([true, true, true])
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
