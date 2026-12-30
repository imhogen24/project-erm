import { afterAll, beforeAll, expect, it, vi } from "vitest"

import type { Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  EVIDENCE_AND_PRIOR_ART,
  INVESTIGATION_PLAN,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
} from "@/lib/tool-id"
import { readScreenAi } from "@/server/ai-check/read-box"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { checkedEvidenceSample } from "./rdp-483"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([checkedEvidenceSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function seen(
  requestId: string,
  toolId: string,
  email = "evidence.lead@university.example",
  role: Role = "PL"
) {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = $1 AND projects.request_id = $2`,
    [email, requestId]
  )

  const { actor, id: projectId } = rows[0]!

  return readScreenAi(database, {
    projectId,
    toolId,
    actor,
    roles: [role],
    isPhaseOpen: true,
    isProjectActive: true,
  })
}

const FIELD_STUDY = "IGA-2026-483"

const LITERATURE = "IGA-2026-483-2"

it("has its second phase open in one project and its third in the other", async () => {
  const { rows } = await database.pool.query<{ id: string; workbook: string }>(
    `SELECT projects.request_id AS id, project_phases.workbook
     FROM project_phases JOIN projects ON projects.id = project_phases.project_id
     WHERE projects.request_id LIKE 'IGA-2026-483%' AND project_phases.state = 'open'
     ORDER BY projects.request_id`
  )

  expect(rows).toEqual([
    { id: FIELD_STUDY, workbook: "04B" },
    { id: LITERATURE, workbook: "04C" },
  ])
})

it("has two suggestions on each screen of the second phase", async () => {
  const plan = await seen(FIELD_STUDY, INVESTIGATION_PLAN)
  const log = await seen(FIELD_STUDY, SOURCE_LOG)

  expect(plan.mayDecide).toBe(true)
  expect(plan.stored).toHaveLength(2)
  expect(plan.stored).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        title: "Does not fit its source",
        proposal: expect.objectContaining({
          rowId: "INV-01",
          cells: { answers: "RQ-02, GAP-02" },
          held: { answers: "RQ-01, GAP-01" },
        }),
      }),
      expect.objectContaining({
        title: "Missing unit",
        entryKind: "note",
        quote: "Delta-P",
      }),
    ])
  )
  expect(log.stored).toHaveLength(2)
  expect(log.stored).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        title: "Estimate as a fact",
        proposal: expect.objectContaining({
          rowId: "LIM-01",
          cells: { evidence: "Stakeholder Est." },
          columns: [{ key: "evidence", label: "Evidence Class" }],
        }),
      }),
      expect.objectContaining({
        title: "Not proven",
        entryKind: "note",
        why: "The record itself says that it is not verified. Check it again.",
      }),
    ])
  )
})

it("has a change, a note of the app and two notes in the third phase", async () => {
  expect((await seen(LITERATURE, SEARCH_STRATEGY)).stored).toMatchObject([
    { title: "More search words", proposal: { rowId: "QRY-06" } },
  ])
  expect((await seen(LITERATURE, SOURCE_SCREENING)).stored).toMatchObject([
    {
      title: "The same source twice",
      entryKind: "note",
      why: "LIT-01 and LIT-11 have the same identifier: 10.1016/j.jfe.2021.",
      quote: "",
    },
  ])

  const { stored } = await seen(LITERATURE, EVIDENCE_AND_PRIOR_ART)

  expect(stored.map(({ entryKind }) => entryKind)).toEqual(["note", "note"])
  expect(new Set(stored.map((each) => "title" in each && each.title))).toEqual(
    new Set(["No number in the finding", "Legal opinion"])
  )
})

it("shows them to the supervisor, who decides nothing", async () => {
  const { stored, mayDecide, mayAsk } = await seen(
    FIELD_STUDY,
    SOURCE_LOG,
    "supervisor.cl3@university.example",
    "SUP"
  )

  expect(stored).toHaveLength(2)
  expect(mayDecide).toBe(false)
  expect(mayAsk).toBe(false)
})

it("stays the same when it is seeded again", async () => {
  const first = await seen(LITERATURE, SEARCH_STRATEGY)

  await seed(testDatabaseUrl(), all)
  expect(await seen(LITERATURE, SEARCH_STRATEGY)).toEqual(first)
})
