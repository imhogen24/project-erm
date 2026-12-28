import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import "@/lib/tools"
import { ASSY_TREE, EDDMS_QA, MASTER_BOM } from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { partsListSample } from "./rdp-423"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

const all = withSamples([partsListSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = partsListSample.project

const one = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  one<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

describe("the sample in its fifth phase", () => {
  it("has four phases approved by the lecturer, and the fifth open with one drawing, one redline and two papers to go", async () => {
    expect(await phases()).toEqual([
      { workbook: "02A", state: "approved" },
      { workbook: "02B", state: "approved" },
      { workbook: "02C", state: "approved" },
      { workbook: "02D", state: "approved" },
      { workbook: "02E", state: "open" },
    ])

    const [project] = await one<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'parts.lead@university.example'
       WHERE request_id = $1`
    )

    const { screens, checks, releases, signOffs } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "02E" },
    })

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [MASTER_BOM, 0],
      [ASSY_TREE, 0],
      [EDDMS_QA, 0],
    ])
    expect(
      checks.map(({ id, found, note, problem }) => [id, found, note, problem])
    ).toEqual([
      ["G-5.1", "18 parts, 11 made, 7 bought", undefined, undefined],
      ["G-5.2", "GHS 4,125", "75 below the cap", undefined],
      ["G-5.3", "57.6 kg", "7.4 below the limit", undefined],
      ["G-5.4", "3 of 3", undefined, undefined],
      ["G-5.5", "15 of 15 nodes, 18 of 18 parts", undefined, undefined],
      ["G-5.6", "7 of 8", undefined, "Not ready: DWG-07."],
      ["G-5.7", "5 of 6, 1 open", undefined, "Not closed: QA-05."],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", false],
      ["REL-02", true],
      ["REL-03", false],
      ["REL-04", true],
      ["REL-05", true],
    ])
    expect(signOffs.filter(({ date }) => date)).toEqual([])
  })

  it("is led by one student who holds all five roles", async () => {
    expect(
      await one(
        `SELECT role FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'parts.lead@university.example'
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
        `SELECT workbook, item, is_checked, revision FROM phase_releases
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook, item`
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

  it("goes on with the release list where a seed stopped, and keeps a No set by hand", async () => {
    const ticks = () =>
      one<{ item: string; is_checked: boolean }>(
        `SELECT item, is_checked FROM phase_releases
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 AND workbook = '02E' ORDER BY item`
      )

    const ofProject =
      "workbook = '02E' AND project_id = (SELECT id FROM projects WHERE request_id = $1)"

    await one(
      `DELETE FROM phase_releases WHERE ${ofProject} AND item <> 'REL-02'`
    )
    await one(
      `UPDATE phase_releases SET is_checked = false WHERE ${ofProject} AND item = 'REL-02'`
    )
    await seed(testDatabaseUrl(), all)

    expect(await ticks()).toEqual([
      { item: "REL-02", is_checked: false },
      { item: "REL-04", is_checked: true },
      { item: "REL-05", is_checked: true },
    ])
  })
})
