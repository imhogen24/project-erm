import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import "@/lib/tools"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"
import { readShownScreen } from "@/server/phases/shown-screen"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { prototypeSample } from "./rdp-437"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

const all = withSamples([prototypeSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = prototypeSample.project

const of = async <Row extends object>(query: string, id = requestId) =>
  (await database.pool.query<Row>(query, [id])).rows

const submissions = (id = requestId) =>
  of(
    `SELECT workbook, decision FROM phase_submissions
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`,
    id
  )

const testedSpecs = (id = requestId) =>
  of(
    `SELECT spec->>'id' AS id, spec->>'property' AS property,
       spec->>'comparison' AS comparison, spec->'target' AS target,
       spec->>'unit' AS unit, spec->>'sources' AS sources
     FROM tool_records JOIN projects ON projects.id = project_id,
       jsonb_array_elements(payload->'specifications') spec
     WHERE request_id = $1 AND tool_id = '02A-P1.6'
       AND spec->>'id' > 'DS-021' ORDER BY 1`,
    id
  )

const SPECS = [
  {
    id: "DS-022",
    property: "Pr1 Function",
    comparison: "At least",
    target: 92,
    unit: "%",
    sources: "LP-001",
  },
  {
    id: "DS-023",
    property: "Pr3 Operational",
    comparison: "At most",
    target: 0,
    unit: "drops/min",
    sources: "LP-010",
  },
]

const readAs = async (email: string, id = requestId) => {
  const [project] = await of<{ id: string }>(
    "SELECT id FROM projects WHERE request_id = $1",
    id
  )

  const [person] = await of<{ id: string }>(
    "SELECT id FROM people WHERE email = $1",
    email
  )

  const ctx = { database, actor: person!.id }
  const input = { projectId: project!.id, workbook: "02F" }

  return { ctx, input, view: await readPhase({ ctx, input }) }
}

describe("the sample in its sixth phase", () => {
  it("has five phases approved by the lecturer, and the sixth open with one step and one deviation to go", async () => {
    expect(await submissions()).toEqual(
      ["02A", "02B", "02C", "02D", "02E"].map((workbook) => ({
        workbook,
        decision: "approved",
      }))
    )

    const { ctx, input, view } = await readAs(
      "prototype.lead@university.example"
    )

    expect(view.state).toBe("open")
    expect(view.screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [PROTO_KIT, 0],
      [BUILD_SAFETY, 0],
      // The six observations and the photos, as nothing was tested yet.
      [TEST_VS_SPEC, 7],
    ])
    expect(
      view.checks.map(({ id, found, note, problem }) => [
        id,
        found,
        note,
        problem,
      ])
    ).toEqual([
      ["G-6.1", "GHS 4,280", "220 below the cap", undefined],
      ["G-6.2", "6 of 6", undefined, undefined],
      ["G-6.3", "5 of 6", undefined, "Not complete: TRV-06."],
      ["G-6.4", "41 h", "9 below the maximum", undefined],
      ["G-6.5", "4 of 5", undefined, "Not closed: DEV-02."],
      ["G-6.6", "5 of 5", undefined, undefined],
      [
        "G-6.7",
        "0 of 6",
        undefined,
        "Not reported: TST-01, TST-02, TST-03, TST-04, TST-05 and 1 more.",
      ],
      [
        "G-6.8",
        "0 of 6",
        undefined,
        "Not passed: TST-01, TST-02, TST-03, TST-04, TST-05 and 1 more.",
      ],
      ["G-6.9", "0 open", undefined, undefined],
      ["G-6.10", "None", undefined, undefined],
    ])

    const { worked } = (await readShownScreen({
      ctx,
      input: { projectId: input.projectId, toolId: BUILD_SAFETY },
    }))!

    expect(worked).toMatchObject({ powerOn: "Hold power-on" })

    const tests = await readShownScreen({
      ctx,
      input: { projectId: input.projectId, toolId: TEST_VS_SPEC },
    })

    expect(tests!.worked).toMatchObject({
      powerOn: "Hold power-on. Not complete: TRV-06. Not closed: DEV-02.",
      passed: "0 of 6",
      passRate: "0.0%",
    })
  })

  it("has the two specifications a prototype is tested against, and so has IGA-2026-016", async () => {
    expect(await testedSpecs()).toEqual(SPECS)
    expect(await testedSpecs("IGA-2026-016")).toEqual(SPECS)
  })

  it("leaves IGA-2026-016 with the build passed and its five phases filled in", async () => {
    const { view } = await readAs(
      "research.lead@university.example",
      "IGA-2026-016"
    )

    expect(
      view.checks.map(({ id, problem }) => [id, problem]).slice(0, 6)
    ).toEqual([1, 2, 3, 4, 5, 6].map((number) => [`G-6.${number}`, undefined]))
    expect(
      await of(
        `SELECT split_part(tool_id, '-', 1) AS phase, count(*)::int
         FROM tool_records JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND tool_id LIKE '02%' GROUP BY 1 ORDER BY 1`,
        "IGA-2026-016"
      )
    ).toEqual([
      { phase: "02A", count: 8 },
      { phase: "02B", count: 6 },
      { phase: "02C", count: 5 },
      { phase: "02D", count: 3 },
      { phase: "02E", count: 3 },
      { phase: "02F", count: 3 },
    ])
  })

  it("stays the same when it is seeded again", async () => {
    const state = async () => [
      await submissions(),
      await submissions("IGA-2026-016"),
      ...(await Promise.all(
        [requestId, "IGA-2026-016"].map((id) =>
          of(
            `SELECT tool_id, payload, tool_records.updated_at FROM tool_records
             JOIN projects ON projects.id = project_id
             WHERE request_id = $1 ORDER BY tool_id`,
            id
          )
        )
      )),
      await of(
        `SELECT limit_key.* FROM project_limits limit_key
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY 1`
      ),
    ]

    const first = await state()

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
