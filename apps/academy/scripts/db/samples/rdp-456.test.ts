import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import "@/lib/tools"
import { readPhase } from "@/server/phases/read-phase"
import { readShownScreen } from "@/server/phases/shown-screen"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  FAILED_TRIAL_NEXT,
  FAILED_TRIAL_WHY,
  failedProofSample,
} from "./rdp-456"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([failedProofSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = failedProofSample.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

async function asLeader() {
  const [project] = await rowsFor<{ id: string; actor: string }>(
    `SELECT projects.id, people.id AS actor FROM projects
     JOIN people ON people.email = 'trials.lead@university.example'
     WHERE request_id = $1`
  )

  return { projectId: project!.id, ctx: { database, actor: project!.actor } }
}

describe("the sample with a failed PoC trial", () => {
  it("fails only CHK-08, CHK-10 and CHK-12, has no wrong cells, and is ready to sign for a thesis-only pass", async () => {
    const { ctx, projectId } = await asLeader()

    const phase = await readPhase({
      ctx,
      input: { projectId, workbook: "04G" },
      now: new Date("2026-12-28T09:00:00Z"),
    })

    expect(
      phase.checks
        .filter(({ problem }) => problem !== undefined)
        .map(({ id }) => id)
    ).toEqual(["CHK-08", "CHK-10", "CHK-12"])

    expect(phase.screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      ["04G-P7.1", 0],
      ["04G-P7.2", 0],
      ["04G-P7.3", 0],
      ["04G-P7.4", 0],
      ["04G-P7.5", 0],
    ])

    expect(phase.releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
      ["REL-05", true],
    ])

    expect(phase.signOffs.every(({ decision }) => decision === "Pending")).toBe(
      true
    )
    expect(phase.failedTests).toEqual([
      {
        id: "TRL-04",
        name: "Peak Feed +10% (38.5 kg/hr Wet Mash)",
        kind: "Performance",
        needed: "DEM-02: At most 12.5 % WB",
        found: "DEM-02: 13.1 % WB",
        screen: { toolId: "04G-P7.4", name: "Trial Execution Log" },
        why: FAILED_TRIAL_WHY,
        next: FAILED_TRIAL_NEXT,
      },
    ])
    expect(phase.targetDate).toBeDefined()
    expect(phase.targetDate! < "2026-12-28").toBe(true)

    const worked = async (toolId: string) =>
      (await readShownScreen({ ctx, input: { projectId, toolId } }))!.worked

    expect(await worked("04G-P7.4")).toMatchObject({
      passed: "5 of 6",
      failed: "1",
      notRun: "0",
      issuesClosed: "2 of 3",
      issuesOpen: "1",
    })
    expect(await worked("04G-P7.5")).toMatchObject({
      averageTrl: "3.4",
      atTarget: "2 of 5",
    })
  })

  it("stays the same when it is seeded again", async () => {
    const state = async () => [
      await rowsFor(
        `SELECT tool_id, payload, tool_records.updated_at FROM tool_records
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY tool_id`
      ),
      await rowsFor(
        `SELECT test_id, why, next FROM phase_test_explanations
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY test_id`
      ),
    ]

    const first = await state()

    await seed(testDatabaseUrl(), all)
    expect(await state()).toEqual(first)
  })
})
