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
import { literatureReview } from "./rdp-428"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([literatureReview])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const { requestId } = literatureReview.project

const rowsFor = async <Row extends object>(query: string) =>
  (await database.pool.query<Row>(query, [requestId])).rows

const phases = () =>
  rowsFor<{ workbook: string; state: string }>(
    `SELECT workbook, state FROM project_phases
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 ORDER BY workbook`
  )

const signed = () =>
  rowsFor(
    `SELECT role FROM phase_signatures
     JOIN projects ON projects.id = project_id
     WHERE request_id = $1 AND workbook = '04C'`
  )

describe("the sample in its literature review", () => {
  it("has two phases approved, and the third complete with nobody signed", async () => {
    expect(await phases()).toEqual([
      { workbook: "04A", state: "approved" },
      { workbook: "04B", state: "approved" },
      { workbook: "04C", state: "open" },
    ])

    const [project] = await rowsFor<{ id: string; actor: string }>(
      `SELECT projects.id, people.id AS actor FROM projects
       JOIN people ON people.email = 'literature.lead@university.example'
       WHERE request_id = $1`
    )

    const { checks, releases, isComplete } = await readPhase({
      ctx: { database, actor: project!.actor },
      input: { projectId: project!.id, workbook: "04C" },
    })

    expect(checks.map(({ found, problem }) => [found, problem])).toEqual([
      ["4 of 4 review limits, 5 of 5 searches, 109 unique records", undefined],
      ["134 found, 109 unique, 9 read in full, 8 included", undefined],
      ["8 included, 2 excluded, 0 pending", undefined],
      ["8 of 8 evidence rows", undefined],
      ["4 of 4 prior-art rows, 0 legal claims", undefined],
      ["4 of 4 themes, 4 of 4 gaps, 0 uncited claims", undefined],
    ])
    expect(releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
    ])
    expect(isComplete).toBe(true)
    expect(await signed()).toEqual([])
  })

  it.each(["IGA-2026-012", "IGA-2026-013"])(
    "keeps %s passing 04C with no records and wasChecked false",
    async (id) => {
      const [row] = (
        await database.pool.query<{ id: string; actor: string }>(
          `SELECT projects.id, people.id AS actor FROM projects
           JOIN people ON people.email = 'research.lead@university.example'
           WHERE request_id = $1`,
          [id]
        )
      ).rows

      expect(
        await readPhase({
          ctx: { database, actor: row!.actor },
          input: { projectId: row!.id, workbook: "04C" },
        })
      ).toMatchObject({ state: "approved", wasChecked: false })
    }
  )

  it("is led by one student who holds the four roles", async () => {
    expect(
      await rowsFor(
        `SELECT role::text FROM person_project_roles
         JOIN projects ON projects.id = project_id
         JOIN people ON people.id = person_id
         WHERE request_id = $1 AND email = 'literature.lead@university.example'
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
        `SELECT workbook, item, is_checked FROM phase_releases
         JOIN projects ON projects.id = project_id
         WHERE request_id = $1 ORDER BY workbook, item`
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
