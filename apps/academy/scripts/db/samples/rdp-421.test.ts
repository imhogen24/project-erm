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
import { simulationSample } from "./rdp-421"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

const all = withSamples([simulationSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = simulationSample.project

const one = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  one<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample in its fourth phase", () => {
  it("has three phases approved by the lecturer, and the fourth open with the sheet's answers", async () => {
    expect(await phases()).toEqual([
      { workbook: "02A", state: "approved" },
      { workbook: "02B", state: "approved" },
      { workbook: "02C", state: "approved" },
      { workbook: "02D", state: "open" },
    ])

    const [project] = await one<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'simulation.lead@university.example'
       WHERE request_id = $1`
    )

    const { screens, checks, releases, isComplete } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "02D" },
    })

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      ["02D-P4.1", 0],
      ["02D-P4.2", 0],
      ["02D-P4.3", 0],
    ])
    expect(checks.map(({ id, found, problem }) => [id, found, problem])).toEqual(
      [
        ["G-4.1", "6 of 6", undefined],
        ["G-4.2", "6 of 6", undefined],
        ["G-4.3", "5 of 5, largest delta 2.783%", undefined],
        ["G-4.4", "5 of 5, largest variance 2.931%", undefined],
        ["G-4.5", "6 of 6, lowest FoS 2.897", undefined],
        ["G-4.6", "2 of 3", "Not closed: OPT-03."],
      ]
    )
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", false],
      ["REL-05", true],
    ])
    expect(isComplete).toBe(false)
  })

  it("is led by one student who holds the five roles", async () => {
    expect(
      await one(
        `SELECT role FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'simulation.lead@university.example'
         ORDER BY role`
      )
    ).toEqual(["PL", "DE", "AN", "CA", "TE"].map((role) => ({ role })))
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
