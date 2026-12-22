import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { PermissionDeniedError } from "@/server/permissions/permissions"

import {
  WorkCellError,
  addWorkCell,
  buildsInFabrication,
  changeWorkCell,
  hubAccessOf,
  removeWorkCell,
  workCellList,
} from "./hub"

const database = createTestDatabase()

async function addProject(name: string, status = "active") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track, status) VALUES ($1, $2, 'Tier_1', $3) RETURNING id",
    [name, `PMI-${Math.round(Math.random() * 1e12)}`, status]
  )

  return rows[0]!.id
}

async function addPerson(name: string, company: Role[], projectId?: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replaceAll(" ", ".")}@imhogen.test`]
  )

  for (const role of company) {
    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )

    if (projectId) {
      await database.pool.query(
        "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
        [rows[0]!.id, projectId, role]
      )
    }
  }

  return rows[0]!.id
}

async function addClient(name: string, projectId: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replaceAll(" ", ".")}@client.test`]
  )

  await database.pool.query(
    "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, 'Client')",
    [rows[0]!.id, projectId]
  )
}

async function addRecord(
  projectId: string,
  toolId: string,
  state: string,
  payload: JsonObject = {},
  cycle = 1
) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload) VALUES ($1, $2, $3, $4::text::record_state, $5) RETURNING id",
    [projectId, toolId, cycle, state, payload]
  )

  return rows[0]!.id
}

let slicer: string

let roaster: string

let ws: string

let pm: string

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  slicer = await addProject("Meat Slicer")
  roaster = await addProject("Coffee Roaster")
  ws = await addPerson("Daniel Amoako", ["WS"])
  pm = await addPerson("Ama Owusu", ["PM"])
  await addRecord(slicer, "D7.7", "locked")
  await addRecord(roaster, "D7.7", "locked")
})

afterAll(async () => {
  await database.pool.end()
})

describe("the fabrication page (D8)", () => {
  it("is kept by the WS, read by the PM, PO and CR, and not seen by others", async () => {
    const po = await addPerson("Kojo Mensah", ["PO"])
    const le = await addPerson("Efua Boateng", ["LE"])

    expect(await hubAccessOf(database, ws)).toBe("write")
    expect(await hubAccessOf(database, pm)).toBe("read")
    expect(await hubAccessOf(database, po)).toBe("read")
    expect(await hubAccessOf(database, le)).toBeUndefined()
  })

  it("lists active projects in fabrication with their client, lead supervisor and locked inspections", async () => {
    await addClient("Kwesi Appiah", slicer)
    await addRecord(slicer, "D8.1", "locked", { supervisor: "Kofi Owusu" })
    await addRecord(slicer, "D8.1", "draft", { supervisor: "Daniel Amoako" }, 2)
    await addRecord(slicer, "D8.5", "locked", { batchName: "Frame" })
    await addRecord(slicer, "D8.5", "locked", { batchName: "Frame" }, 2)
    await addRecord(slicer, "D8.5", "submitted", { batchName: "Frame" }, 3)

    const waiting = await addProject("Not Yet")
    const closed = await addProject("Closed")
    const halted = await addProject("Halted", "on_hold")

    await addRecord(waiting, "D7.6", "locked")
    await addRecord(closed, "D7.7", "locked")
    await addRecord(closed, "D8.6", "locked")
    await addRecord(halted, "D7.7", "locked")

    expect(await buildsInFabrication(database)).toEqual([
      expect.objectContaining({
        name: "Meat Slicer",
        client: "Kwesi Appiah",
        supervisor: "Daniel Amoako",
        inspections: 2,
      }),
      expect.objectContaining({
        name: "Coffee Roaster",
        client: null,
        supervisor: null,
        inspections: 0,
      }),
    ])
  })

  it("lets the WS add, change and remove machines, each logged", async () => {
    const welding = await addWorkCell(database, ws, {
      name: " Heavy Welding Bay 1 ",
      status: "in_use",
      projectId: slicer,
    })

    expect(welding).toMatchObject({
      name: "Heavy Welding Bay 1",
      status: "in_use",
      projectId: slicer,
    })

    const idle = await changeWorkCell(database, ws, welding.id, {
      name: "Heavy Welding Bay 1",
      status: "idle",
      projectId: roaster,
    })

    expect(idle).toMatchObject({ status: "idle", projectId: null })

    await removeWorkCell(database, ws, welding.id)

    expect(await workCellList(database)).toEqual([])

    const { rows } = await database.pool.query<{ action: string }>(
      "SELECT action FROM work_cell_log ORDER BY created_at, action"
    )

    expect(rows.map((row) => row.action)).toEqual([
      "added",
      "changed",
      "removed",
    ])
    await expect(
      database.pool.query("DELETE FROM work_cell_log")
    ).rejects.toThrow("cannot be changed or deleted")
  })

  it("refuses a blank or repeated name, In Use without a project in fabrication, and anyone but the WS", async () => {
    await addWorkCell(database, ws, {
      name: "CNC Plasma Table",
      status: "idle",
      projectId: null,
    })

    await expect(
      addWorkCell(database, ws, { name: " ", status: "idle", projectId: null })
    ).rejects.toThrow(new WorkCellError("Name the machine or work cell"))
    await expect(
      addWorkCell(database, ws, {
        name: "cnc plasma table",
        status: "idle",
        projectId: null,
      })
    ).rejects.toThrow(new WorkCellError("cnc plasma table is already listed"))
    await expect(
      addWorkCell(database, ws, {
        name: "Press Brake",
        status: "in_use",
        projectId: null,
      })
    ).rejects.toThrow(new WorkCellError("Pick the project it is working on"))

    const waiting = await addProject("Not Yet")

    await expect(
      addWorkCell(database, ws, {
        name: "Press Brake",
        status: "in_use",
        projectId: waiting,
      })
    ).rejects.toThrow(new WorkCellError("That project is not in fabrication"))
    await expect(
      addWorkCell(database, pm, {
        name: "Press Brake",
        status: "idle",
        projectId: null,
      })
    ).rejects.toThrow(PermissionDeniedError)
  })
})
