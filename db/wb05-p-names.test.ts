import { readFileSync } from "node:fs"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject } from "./schema"
import { createTestDatabase, resetTestData } from "./testing"

const database = createTestDatabase()

// The migration that renames Workbook 5's tools from CATK to P numbers and
// splits CATK1.6 into P1.6 and P2.1, run again on records written under the
// old IDs.
const statements = readFileSync(
  "./db/migrations/0032_wb05_p_names.sql",
  "utf8"
).split("--> statement-breakpoint")

async function migrate() {
  for (const statement of statements) {
    await database.pool.query(statement)
  }
}

const partA = {
  specifications: [{ category: "Purpose", statement: "Slices meat" }],
}

const partB = {
  planSteps: [{ processCode: "P2.1", status: "Complete" }],
  reviewSummary: [{ reviewArea: "Feasibility", decision: "Approved" }],
  overallDecision: "Approved",
}

let projectId: string

let he: string

async function addRecord(
  toolId: string,
  state: string,
  payload: JsonObject,
  approved = false
) {
  const at = approved ? "2027-01-06T09:00:00Z" : null

  const { rows } = await database.pool.query<{ id: string }>(
    `INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_by, submitted_at, approved_by, approved_at, locked_at)
     VALUES ($1, $2, 1, $3, $4, $5, $6, $5, $6, $6) RETURNING id`,
    [projectId, toolId, state, payload, approved ? he : null, at]
  )

  return rows[0]!.id
}

async function recordsOf(toolId: string) {
  const { rows } = await database.pool.query<{
    state: string
    payload: object
    approved_by: string | null
    locked_at: Date | null
  }>(
    "SELECT state, payload, approved_by, locked_at FROM tool_records WHERE project_id = $1 AND tool_id = $2",
    [projectId, toolId]
  )

  return rows
}

beforeEach(async () => {
  await resetTestData(database)

  const project = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`Tier_1-${Math.round(Math.random() * 1e12)}`]
  )

  projectId = project.rows[0]!.id

  const person = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ('Yaw Asante', 'yaw.asante@imhogen.test') RETURNING id"
  )

  he = person.rows[0]!.id
})

afterAll(async () => {
  await database.pool.end()
})

describe("renaming Workbook 5's tools to P numbers", () => {
  it("splits a locked CATK1.6 into a locked P1.6 and a locked P2.1", async () => {
    await addRecord("CATK1.6", "locked", { ...partA, ...partB }, true)

    await migrate()

    expect(await recordsOf("CATK1.6")).toEqual([])

    const [specification] = await recordsOf("P1.6")
    const [planning] = await recordsOf("P2.1")

    expect(specification).toMatchObject({ state: "locked", payload: partA })
    expect(planning).toMatchObject({
      state: "locked",
      payload: partB,
      approved_by: he,
    })
    expect(planning!.locked_at).toEqual(specification!.locked_at)
  })

  it("leaves P2.1 a draft holding part (b) when CATK1.6 was not locked", async () => {
    await addRecord("CATK1.6", "submitted", {
      ...partA,
      planSteps: partB.planSteps,
    })

    await migrate()

    expect(await recordsOf("P1.6")).toMatchObject([
      { state: "submitted", payload: partA },
    ])
    expect(await recordsOf("P2.1")).toMatchObject([
      {
        state: "draft",
        payload: { planSteps: partB.planSteps },
        approved_by: null,
        locked_at: null,
      },
    ])
  })

  it("keeps a void CATK1.6 whole as a void P1.6, with no P2.1", async () => {
    await addRecord("CATK1.6", "void", { ...partA, ...partB })

    await migrate()

    expect(await recordsOf("P1.6")).toMatchObject([
      { state: "void", payload: { ...partA, ...partB } },
    ])
    expect(await recordsOf("P2.1")).toEqual([])
  })

  it("moves every other tool to its new ID with its values", async () => {
    await addRecord("CATK1.7", "locked", { projectObjective: "Slice" }, true)
    await addRecord("CATK2.2", "draft", { operations: [] })

    await migrate()

    expect(await recordsOf("P2.2")).toMatchObject([
      { state: "locked", payload: { projectObjective: "Slice" } },
    ])
    expect(await recordsOf("P3a.2")).toMatchObject([{ state: "draft" }])
  })

  it("points old notification links at the renamed tools", async () => {
    const recordId = await addRecord("CATK2.1", "submitted", {})

    await database.pool.query(
      "INSERT INTO notifications (person_id, kind, title, project_id, record_id, path) VALUES ($1, 'approval_needed', 'P', $2, $3, $4), ($1, 'approval_needed', 'P', $2, $3, $5)",
      [
        he,
        projectId,
        recordId,
        `/projects/${projectId}/tools/CATK2.1`,
        `/projects/${projectId}/tools/CATK1.7?cycle=1`,
      ]
    )

    await migrate()

    const { rows } = await database.pool.query<{ path: string }>(
      "SELECT path FROM notifications ORDER BY path"
    )

    expect(rows.map((row) => row.path)).toEqual([
      `/projects/${projectId}/tools/P2.2?cycle=1`,
      `/projects/${projectId}/tools/P3a.1`,
    ])

    await expect(
      database.pool.query("DELETE FROM notifications")
    ).rejects.toThrow(/cannot be deleted/)
  })
})
