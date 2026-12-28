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
import { readShownScreen } from "@/server/phases/shown-screen"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { proofSample } from "./rdp-455"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([proofSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = proofSample.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

async function asLeader() {
  const [project] = await rowsFor<{ id: string; actor: string }>(
    `SELECT projects.id, people.id AS actor FROM projects
     JOIN people ON people.email = 'proof.lead@university.example'
     WHERE request_id = $1`
  )

  return { projectId: project!.id, ctx: { database, actor: project!.actor } }
}

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample in its proof of concept", () => {
  it("has six phases approved, each opened after the one before, and the seventh complete", async () => {
    expect(await phases()).toEqual([
      ...["04A", "04B", "04C", "04D", "04E", "04F"].map((workbook) => ({
        workbook,
        state: "approved",
      })),
      { workbook: "04G", state: "open" },
    ])

    const opened = await rowsFor<{ opened_at: Date }>(
      `SELECT opened_at FROM project_phases
       JOIN projects ON projects.id = project_id
       WHERE request_id = $1 ORDER BY workbook`
    )

    const times = opened.map((row) => row.opened_at.getTime())

    expect(times).toEqual(times.toSorted((a, b) => a - b))

    const { ctx, projectId } = await asLeader()

    const { checks, releases, screens } = await readPhase({
      ctx,
      input: { projectId, workbook: "04G" },
    })

    expect(checks.map(({ found, problem }) => [found, problem])).toEqual([
      ["5 of 5 boundaries", undefined],
      ["5 of 5 criteria", undefined],
      ["5 of 5 subsystems", undefined],
      ["8 of 8 items", undefined],
      ["GHS 11,800", undefined],
      ["6 of 6", undefined],
      ["6 of 6", undefined],
      ["6 of 6", undefined],
      ["0 open", undefined],
      ["0 open", undefined],
      ["5 of 5", undefined],
      ["5 of 5", undefined],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
      ["REL-05", true],
    ])
    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      ["04G-P7.1", 0],
      ["04G-P7.2", 0],
      ["04G-P7.3", 0],
      ["04G-P7.4", 0],
      ["04G-P7.5", 0],
    ])
  })

  it("shows the sheet's figures under the budget its supervisor set", async () => {
    const { ctx, projectId } = await asLeader()
    const { limits } = await readLimits({ ctx, input: { projectId } })

    expect(limits.find(({ key }) => key === "max_poc_budget")?.value).toBe(
      12_500
    )

    const worked = async (toolId: string) =>
      (await readShownScreen({ ctx, input: { projectId, toolId } }))!.worked

    expect(await worked("04G-P7.1")).toMatchObject({
      boundariesLocked: "5 of 5",
      creepFlags: "0",
      criteriaLocked: "5 of 5",
    })
    expect(await worked("04G-P7.2")).toMatchObject({
      pocCost: "GHS 11,800",
      budgetCap: "GHS 12,500",
      budgetLeft: "GHS 700 left",
    })
    expect(await worked("04G-P7.3")).toMatchObject({
      inspectionsCleared: "6 of 6",
      trials: "Cleared for trials",
    })
    expect(await worked("04G-P7.4")).toMatchObject({
      clearance: "Cleared for trials",
      passed: "6 of 6",
      failed: "0",
      notRun: "0",
      issuesClosed: "3 of 3",
      issuesOpen: "0",
      maxOpenIssues: "0",
    })
    expect(await worked("04G-P7.5")).toMatchObject({
      averageTrl: "4.0",
      atTarget: "5 of 5",
    })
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
