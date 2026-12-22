import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { ensureToolsRegistered } from "@/lib/tools"

import { projectsInQa, seesQualityHub } from "./hub"

const database = createTestDatabase()

ensureToolsRegistered()

const now = new Date("2027-08-01T12:00:00Z")

async function addProject(name: string, status = "active") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track, status) VALUES ($1, $2, 'Tier_1', $3) RETURNING id",
    [name, `PMI-${Math.round(Math.random() * 1e12)}`, status]
  )

  return rows[0]!.id
}

async function addPerson(name: string, company: Role[]) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replaceAll(" ", ".")}@imhogen.test`]
  )

  for (const role of company) {
    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function addRecord(
  projectId: string,
  toolId: string,
  state: string,
  payload: JsonObject = {},
  cycle = 1,
  lockedAt?: string
) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, $3, $4::text::record_state, $5, $6)",
    [
      projectId,
      toolId,
      cycle,
      state,
      payload,
      lockedAt ?? (state === "locked" ? "2027-07-01T10:00:00Z" : null),
    ]
  )
}

const failedVisual = { checks: [{ item: "Weld Spatter", result: "Fail" }] }

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("the quality page (D9)", () => {
  it("is read by the QA, the PM and CR, and not seen by others", async () => {
    expect(
      await seesQualityHub(database, await addPerson("Mavis", ["QA"]))
    ).toBe(true)
    expect(await seesQualityHub(database, await addPerson("Ama", ["PM"]))).toBe(
      true
    )
    expect(await seesQualityHub(database, await addPerson("Esi", ["CR"]))).toBe(
      true
    )
    expect(
      await seesQualityHub(database, await addPerson("Daniel", ["WS"]))
    ).toBe(false)
  })

  it("lists active projects in testing, open NCRs first, with each inspection, the NCRs, the certificate and the clearance", async () => {
    const certified = await addProject("Coffee Roaster")
    const failing = await addProject("Meat Slicer")
    const early = await addProject("Cassava Grater")
    const released = await addProject("Maize Mill")
    const gone = await addProject("Rice Huller")
    const building = await addProject("Oil Press")
    const halted = await addProject("Yam Pounder", "on_hold")

    for (const project of [certified, failing, early, released, gone, halted]) {
      await addRecord(project, "D8.6", "locked")
    }

    await addRecord(building, "D7.7", "locked")

    // All passed, the visual failure waived, certified.
    await addRecord(certified, "D9.2", "locked", failedVisual)
    await addRecord(certified, "D9.5", "locked", {
      failedTool: "D9.2",
      failedCycle: 1,
      decision: "USE AS-IS (Requires Client Waiver)",
    })
    await addRecord(certified, "D9.3", "locked")
    await addRecord(certified, "D9.4", "locked")
    await addRecord(certified, "D9.7", "locked", {}, 1, "2027-07-08T15:00:00Z")

    // The visual check failed, its NCR still open, Run 2 under way.
    await addRecord(failing, "D9.2", "locked", failedVisual)
    await addRecord(failing, "D9.5", "submitted", {
      failedTool: "D9.2",
      failedCycle: 1,
    })
    await addRecord(failing, "D9.2", "draft", {}, 2)

    // Only D9.2 under way.
    await addRecord(early, "D9.2", "draft")

    // Cleared 10 days ago, and 40 days ago.
    await addRecord(released, "D9.8", "locked", {}, 1, "2027-07-22T10:00:00Z")
    await addRecord(gone, "D9.8", "locked", {}, 1, "2027-06-22T10:00:00Z")

    const rows = await projectsInQa(database, now)

    expect(rows.map((row) => row.name)).toEqual([
      "Meat Slicer",
      "Coffee Roaster",
      "Cassava Grater",
      "Maize Mill",
    ])
    expect(rows[0]).toMatchObject({
      inspections: [
        { result: "In progress", run: 2 },
        { result: undefined },
        { result: undefined },
      ],
      openNcrs: 1,
      totalNcrs: 1,
      certificate: "Not started",
    })
    expect(rows[1]).toMatchObject({
      inspections: [
        { result: "Waived", run: 1 },
        { result: "Passed", run: 1 },
        { result: "Passed", run: 1 },
      ],
      openNcrs: 0,
      totalNcrs: 1,
      certificate: "Signed",
      certifiedOn: "2027-07-08",
    })
    expect(rows[3]?.clearedOn).toBe("2027-07-22")
  })
})
