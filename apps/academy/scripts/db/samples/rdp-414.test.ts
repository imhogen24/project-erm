import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  MEB_SUMMARY,
} from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { flourLine } from "./rdp-414"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([flourLine])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function one<Row extends Record<string, unknown>>(sql: string) {
  const { rows } = await database.pool.query<Row>(sql)

  expect(rows).toHaveLength(1)

  return rows[0]!
}

describe("IGA-2026-414, the cassava flour line", () => {
  it("is led by Adwoa Sarpong in a workspace of their own", async () => {
    expect(
      await one(
        `SELECT project.name, workspace.name AS workspace, workspace.plan::text AS plan,
           (SELECT array_agg(held.role::text ORDER BY held.role::text)
            FROM person_project_roles held
            JOIN people person ON person.id = held.person_id
            WHERE held.project_id = project.id
              AND person.email = 'flow.lead@university.example') AS roles
         FROM projects project
         JOIN project_details details ON details.project_id = project.id
         JOIN workspaces workspace ON workspace.id = details.workspace_id
         WHERE project.request_id = 'IGA-2026-414'`
      )
    ).toEqual({
      name: "1,000 kg/hr Flash-Dried HQCF Cassava Flour Line",
      workspace: "Flour Line Design Team 2026",
      plan: "academy_free",
      roles: ["AN", "DE", "PL"],
    })
  })

  it("has P3 open with all seven checks passed, nothing missing and REL-01 to REL-04 on Checked, and nobody signed", async () => {
    const { id: projectId } = await one<{ id: string }>(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-414'"
    )

    const { id: actor } = await one<{ id: string }>(
      "SELECT id FROM people WHERE email = 'flow.lead@university.example'"
    )

    const phase = await readPhase({
      ctx: { database, actor },
      input: { projectId, workbook: "03C" },
    })

    expect(phase.screens).toMatchObject([
      { toolId: DESIGN_BASIS, wrong: 0 },
      { toolId: MASS_BALANCE, wrong: 0 },
      { toolId: ENERGY_BALANCE, wrong: 0 },
      { toolId: MEB_SUMMARY, wrong: 0 },
    ])
    expect(phase.checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["CHK-01", undefined],
      ["CHK-02", undefined],
      ["CHK-03", undefined],
      ["CHK-04", undefined],
      ["CHK-05", undefined],
      ["CHK-06", undefined],
      ["CHK-07", undefined],
    ])
    expect(phase.releases).toMatchObject([
      { id: "REL-01", isChecked: true },
      { id: "REL-02", isChecked: true },
      { id: "REL-03", isChecked: true },
      { id: "REL-04", isChecked: true },
    ])
    expect(phase.isComplete).toBe(true)

    const { rows } = await database.pool.query(
      "SELECT 1 FROM phase_signatures WHERE project_id = $1",
      [projectId]
    )

    expect(rows).toEqual([])
  })

  it("changes nothing when seeded twice", async () => {
    const { id: projectId } = await one<{ id: string }>(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-414'"
    )

    const before = await database.pool.query(
      `SELECT tool_id, payload FROM tool_records
       WHERE project_id = $1 AND state != 'void'
       ORDER BY tool_id`,
      [projectId]
    )

    await seed(testDatabaseUrl(), all)

    const after = await database.pool.query(
      `SELECT tool_id, payload FROM tool_records
       WHERE project_id = $1 AND state != 'void'
       ORDER BY tool_id`,
      [projectId]
    )

    expect(after.rows).toEqual(before.rows)
  })
})
