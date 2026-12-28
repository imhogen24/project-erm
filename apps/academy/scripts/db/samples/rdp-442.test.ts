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
import { experimentSample } from "./rdp-442"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([experimentSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = experimentSample.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

const reviews = () =>
  rowsFor<{ decision: string | null }>(
    `SELECT number, content_hash, asked_at, decision, replaced_at
     FROM test_plan_reviews JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY number`
  )

async function asLeader() {
  const [project] = await rowsFor<{ id: string; actor: string }>(
    `SELECT projects.id, people.id AS actor FROM projects
     JOIN people ON people.email = 'experiment.lead@university.example'
     WHERE request_id = $1`
  )

  return {
    projectId: project!.id,
    ctx: { database, actor: project!.actor },
  }
}

const signaturesIn = (workbook: string) =>
  database.pool
    .query(
      `SELECT role FROM phase_signatures
       JOIN projects ON projects.id = project_id
       WHERE request_id = $1 AND workbook = $2`,
      [requestId, workbook]
    )
    .then(({ rows }) => rows)

describe("the sample in its experiments", () => {
  it("had its plan approved after the phase opened and before the first test, as in the sheet", async () => {
    const [review] = await rowsFor<{ asked_at: Date; decided_at: Date }>(
      `SELECT asked_at, decided_at FROM test_plan_reviews
       JOIN projects ON projects.id = project_id WHERE request_id = $1`
    )

    const [phase] = await rowsFor<{ opened_at: Date }>(
      `SELECT opened_at FROM project_phases
       JOIN projects ON projects.id = project_id
       WHERE request_id = $1 AND workbook = '04F'`
    )

    expect(review!.decided_at.toISOString().slice(0, 10)).toBe("2026-12-16")
    expect(review!.decided_at.getTime()).toBeLessThan(
      Date.parse("2026-12-16T09:00:00Z")
    )
    expect(review!.asked_at.getTime()).toBeLessThan(
      review!.decided_at.getTime()
    )
    expect(phase!.opened_at.getTime()).toBeLessThan(review!.asked_at.getTime())
  })

  it("has five phases approved, the fifth as Conditionally Feasible, and its tests done with an approved plan", async () => {
    expect(await phases()).toEqual([
      ...["04A", "04B", "04C", "04D", "04E"].map((workbook) => ({
        workbook,
        state: "approved",
      })),
      { workbook: "04F", state: "open" },
    ])

    const { ctx, projectId } = await asLeader()

    const read = (workbook: string) =>
      readPhase({ ctx, input: { projectId, workbook } })

    expect((await read("04E")).checks.at(-1)).toMatchObject({
      found: "Conditionally Feasible, 5 of 5 points pass",
    })

    const { checks, releases, screens } = await read("04F")

    expect(checks.map(({ found, problem }) => [found, problem])).toEqual([
      ["4 hypotheses, 10 runs, 22 replicates", undefined],
      ["Approved", undefined],
      ["5 of 5", undefined],
      ["3.24%", undefined],
      ["10 of 10 valid", undefined],
      ["4 of 4 supported", undefined],
      ["3 of 3", undefined],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
    ])

    for (const id of ["04F-P6.1", "04F-P6.2", "04F-P6.3", "04F-P6.4"]) {
      expect(screens.find(({ toolId }) => toolId === id)).toMatchObject({
        wrong: 0,
        state: "draft",
      })
    }

    expect(await reviews()).toMatchObject([{ decision: "approved" }])
    expect(await signaturesIn("04F")).toEqual([])
  })

  it("has the ceiling its supervisor set, and the two limits of the plan", async () => {
    const { ctx, projectId } = await asLeader()
    const { limits } = await readLimits({ ctx, input: { projectId } })

    const valueOf = (key: string) =>
      limits.find((limit) => limit.key === key)?.value

    expect(valueOf("capex_ceiling")).toBe(265_000)
    expect(valueOf("min_doe_runs")).toBe(8)
    expect(valueOf("min_replicates")).toBe(2)
  })

  it("is led by one student who holds the four roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'experiment.lead@university.example'
         ORDER BY role::text`
      )
    ).toEqual(["AN", "DE", "PL", "TE"].map((role) => ({ role })))
  })

  it("stays the same when it is seeded again", async () => {
    const state = async () => [
      await phases(),
      await reviews(),
      await rowsFor(
        `SELECT tool_id, payload, tool_records.updated_at FROM tool_records
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY tool_id`
      ),
      await rowsFor(
        `SELECT workbook, submitted_at, decision, decided_at
         FROM phase_submissions JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook`
      ),
    ]

    const first = await state()

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
