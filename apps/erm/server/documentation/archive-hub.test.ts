import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { ensureToolsRegistered } from "@/lib/tools"

import { projectsInArchive, seesArchiveHub } from "./archive-hub"

const database = createTestDatabase()

ensureToolsRegistered()

async function addProject(name: string, requestId: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ($1, $2, 'Tier_1') RETURNING id",
    [name, requestId]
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

async function lock(
  projectId: string,
  toolId: string,
  lockedAt: string,
  payload: JsonObject = {}
) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', $3, $4)",
    [projectId, toolId, payload, lockedAt]
  )
}

// Workbook 10 open on `opened`, and each of `tools` locked the day after
// the last.
async function reach(projectId: string, opened: string, tools: string[]) {
  await lock(projectId, "D9.8", `${opened}T09:00:00Z`)

  const day = new Date(`${opened}T09:00:00Z`)

  for (const tool of tools) {
    day.setUTCDate(day.getUTCDate() + 1)
    await lock(
      projectId,
      tool,
      day.toISOString(),
      tool === "D10.6" ? { warrantyEnd: "2028-08-20" } : {}
    )
  }
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("the archive page (D10)", () => {
  it("is read by CR and the PM, and not seen by others", async () => {
    expect(
      await seesArchiveHub(database, await addPerson("Efua", ["CR"]))
    ).toBe(true)
    expect(await seesArchiveHub(database, await addPerson("Ama", ["PM"]))).toBe(
      true
    )
    expect(
      await seesArchiveHub(database, await addPerson("Mavis", ["QA"]))
    ).toBe(false)
  })

  it("lists each project in Workbook 10 by its step and dates, in documentation first, then handed over newest first", async () => {
    await addProject("Not there yet", "T1-1")

    const early = await addProject("Meat Slicer", "T1-2")
    const late = await addProject("Grain Dryer", "T1-3")
    const done = await addProject("Cassava Grater", "T1-4")
    const doneLater = await addProject("Palm Press", "T1-5")

    await reach(late, "2027-07-10", ["D10.1", "D10.2"])
    await reach(early, "2027-07-01", ["D10.1", "D10.2", "D10.3", "D10.4"])

    const all = ["D10.1", "D10.2", "D10.3", "D10.4", "D10.5", "D10.6"]

    await reach(done, "2027-06-01", all)
    await reach(doneLater, "2027-06-05", all)

    const rows = await projectsInArchive(database)

    expect(rows.map((row) => row.name)).toEqual([
      "Meat Slicer",
      "Grain Dryer",
      "Palm Press",
      "Cassava Grater",
    ])
    expect(rows[0]).toMatchObject({
      requestId: "T1-2",
      step: "D10.5 R&D Lessons Learned Log",
      tdpIssuedOn: "2027-07-04",
      archiveLockedOn: "2027-07-05",
      handedOverOn: undefined,
      warrantyEnds: undefined,
    })
    expect(rows[1]).toMatchObject({
      step: "D10.3 Final Technical Data Package Manifest",
      tdpIssuedOn: undefined,
    })
    expect(rows[2]).toMatchObject({
      step: "Handed over",
      handedOverOn: "2027-06-11",
      warrantyEnds: "2028-08-20",
    })
  })

  it("finds a project by its request ID, client or name, in any case", async () => {
    const slicer = await addProject("Meat Slicer", "T1-2")
    const dryer = await addProject("Grain Dryer", "T1-3")

    await reach(slicer, "2027-07-01", [])
    await reach(dryer, "2027-07-02", [])

    const client = await addPerson("Asante Mills", [])

    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, 'Client')",
      [client, dryer]
    )

    const names = async (query: string) =>
      (await projectsInArchive(database, query)).map((row) => row.name)

    expect(await names("slicer")).toEqual(["Meat Slicer"])
    expect(await names("t1-3")).toEqual(["Grain Dryer"])
    expect(await names("ASANTE")).toEqual(["Grain Dryer"])
    expect(await names("boiler")).toEqual([])
  })
})
