import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import "@/lib/tools"
import { readLimits } from "@/server/limits/read-limits"
import { readPhase } from "@/server/phases/read-phase"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { feasibilitySample } from "./rdp-435"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([feasibilitySample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = feasibilitySample.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

async function asLeader() {
  const [project] = await rowsFor<{ id: string; actor: string }>(
    `SELECT projects.id, people.id AS actor FROM projects
     JOIN people ON people.email = 'feasibility.lead@university.example'
     WHERE request_id = $1`
  )

  return {
    projectId: project!.id,
    ctx: { database, actor: project!.actor },
  }
}

describe("the sample in its feasibility phase", () => {
  it("has four phases approved, and the three screens of the fifth complete", async () => {
    expect(await phases()).toEqual([
      { workbook: "04A", state: "approved" },
      { workbook: "04B", state: "approved" },
      { workbook: "04C", state: "approved" },
      { workbook: "04D", state: "approved" },
      { workbook: "04E", state: "open" },
    ])

    const { ctx, projectId } = await asLeader()

    const { checks, releases, screens, signOffs } = await readPhase({
      ctx,
      input: { projectId, workbook: "04E" },
    })

    expect(checks.map(({ found, problem }) => [found, problem])).toEqual([
      ["6 requirements, 3 approaches", undefined],
      ["6 subsystems, 4 gaps", undefined],
      ["3 approaches, 5 readiness rows", undefined],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
    ])
    expect(
      screens.filter(({ wrong }) => wrong === 0).map(({ toolId }) => toolId)
    ).toEqual(expect.arrayContaining(["04E-P5.1", "04E-P5.2", "04E-P5.3"]))
    expect(signOffs.filter(({ date }) => date)).toEqual([])

    // The sample screen is empty.
    expect(
      await rowsFor(
        `SELECT tool_id FROM tool_records JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND tool_id = 'S4'`
      )
    ).toEqual([])
  })

  it("has the ceiling its supervisor set", async () => {
    const { ctx, projectId } = await asLeader()
    const { limits } = await readLimits({ ctx, input: { projectId } })

    expect(limits.find(({ key }) => key === "capex_ceiling")).toMatchObject({
      value: 265_000,
      lastChanged: { by: "Dr. K. Mensah-Bonsu" },
    })
  })

  it("is led by one student who holds the four roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'feasibility.lead@university.example'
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
        `SELECT workbook, item, is_checked, revision FROM phase_releases
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook, item`
      ),
      await rowsFor(
        `SELECT workbook, submitted_at, decision, decided_at
         FROM phase_submissions JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook`
      ),
      await rowsFor(
        `SELECT "limit", value, changed_at FROM project_limits
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY "limit"`
      ),
    ]

    const first = await state()

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
