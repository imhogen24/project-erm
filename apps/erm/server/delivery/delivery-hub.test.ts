import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { ensureToolsRegistered } from "@/lib/tools"

import { projectsInDelivery, seesDeliveryHub } from "./delivery-hub"

const database = createTestDatabase()

ensureToolsRegistered()

const today = "2027-03-10"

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

async function record(
  projectId: string,
  toolId: string,
  state: "draft" | "submitted" | "locked",
  payload: JsonObject = {},
  lockedAt = "2027-03-01T09:00:00Z"
) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, $3, $4, $5)",
    [projectId, toolId, state, payload, state === "locked" ? lockedAt : null]
  )
}

// Workbook 11 open, and D11.1 at `state`, the machine due on `target`.
async function dispatch(
  projectId: string,
  state: "draft" | "locked",
  target: string
) {
  await record(projectId, "D9.8", "locked", {}, "2027-02-20T09:00:00Z")
  await record(projectId, "D11.1", state, {
    dispatchDate: "2027-03-02",
    dispatchTime: "08:30",
    targetDate: target,
    vehicleRegistration: "GR-1234-25",
    driverName: "Kwame Mensah",
    driverPhone: "024 123 4567",
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("the delivery page (D11)", () => {
  it("is read by the LO, the PM and IT/Admin, and not seen by others", async () => {
    for (const role of ["LO", "PM", "IT/Admin"] as const) {
      expect(
        await seesDeliveryHub(
          database,
          await addPerson(`Staff ${role}`, [role])
        )
      ).toBe(true)
    }

    expect(
      await seesDeliveryHub(database, await addPerson("Mavis", ["QA"]))
    ).toBe(false)
  })

  it("lists each project in Workbook 11 by its records, the soonest target first and those handed over last", async () => {
    await addProject("Not there yet", "T1-1")

    const planned = await addProject("Grain Dryer", "T1-2")
    const late = await addProject("Meat Slicer", "T1-3")
    const damaged = await addProject("Palm Press", "T1-4")
    const accepting = await addProject("Cassava Grater", "T1-5")
    const done = await addProject("Rice Huller", "T1-6")

    await dispatch(planned, "draft", "2027-03-20")
    await dispatch(late, "locked", "2027-03-05")
    await dispatch(damaged, "locked", "2027-03-08")
    await record(damaged, "D11.2", "draft", {
      arrivalDate: "2027-03-07",
      damage: [{ status: "Intact" }, { status: "Damaged" }],
    })
    await dispatch(accepting, "locked", "2027-03-04")
    await record(accepting, "D11.2", "locked", { arrivalDate: "2027-03-04" })
    await record(accepting, "D11.3", "submitted")
    await dispatch(done, "locked", "2027-02-25")
    await record(done, "D11.2", "locked")
    await record(done, "D11.3", "locked")
    await record(done, "D11.4", "locked")
    await record(done, "D11.5", "locked", {}, "2027-03-03T10:00:00Z")
    await database.pool.query(
      "UPDATE projects SET handover_date = '2027-02-27' WHERE id = $1",
      [done]
    )

    const rows = await projectsInDelivery(database, today)

    expect(rows.map((row) => row.name)).toEqual([
      "Cassava Grater",
      "Meat Slicer",
      "Palm Press",
      "Grain Dryer",
      "Rice Huller",
    ])
    expect(rows[0]).toMatchObject({
      requestId: "T1-5",
      dispatchedOn: "2027-03-02",
      dispatchedAt: "08:30",
      vehicle: "GR-1234-25",
      driver: "Kwame Mensah",
      driverPhone: "024 123 4567",
      targetOn: "2027-03-04",
      overdue: false,
      arrival: "Intact",
      acceptance: "Waiting on client",
      handedOverOn: undefined,
      billingAuthorizedOn: undefined,
    })
    // Passed with nothing arrived: overdue.
    expect(rows[1]).toMatchObject({
      overdue: true,
      arrival: undefined,
      acceptance: "Not started",
    })
    // Arrived with a point being fixed: not overdue.
    expect(rows[2]).toMatchObject({
      overdue: false,
      arrival: "Damage being fixed",
    })
    // Not yet dispatched: the plan, without a dispatch.
    expect(rows[3]).toMatchObject({
      dispatchedOn: undefined,
      vehicle: "GR-1234-25",
      targetOn: "2027-03-20",
    })
    expect(rows[4]).toMatchObject({
      acceptance: "Accepted",
      handedOverOn: "2027-02-27",
      billingAuthorizedOn: "2027-03-03",
    })
  })

  it("keeps a project 30 days after its final billing is authorized", async () => {
    const recent = await addProject("Rice Huller", "T1-1")
    const old = await addProject("Oil Expeller", "T1-2")

    for (const [project, billed] of [
      [recent, "2027-02-08T10:00:00Z"],
      [old, "2027-02-07T10:00:00Z"],
    ] as const) {
      await dispatch(project, "locked", "2027-01-20")
      await record(project, "D11.5", "locked", {}, billed)
    }

    expect(
      (await projectsInDelivery(database, today)).map((row) => row.name)
    ).toEqual(["Rice Huller"])
  })
})
