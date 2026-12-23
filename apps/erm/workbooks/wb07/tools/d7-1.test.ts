import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { getDocumentControl } from "@/server/document-control/document-control"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { billOfMaterialsValues } from "@/server/procurement/bill-of-materials"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d71 } from "./d7-1"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let ae: string

let le: string

async function addProject(track = "Tier_1") {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
  )

  return rows[0]!.id
}

async function addPerson(name: string, held: Role[]) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replaceAll(" ", ".")}@imhogen.test`]
  )

  for (const role of held) {
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
      [rows[0]!.id, projectId, role]
    )

    if (role === "Client") continue

    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function addRecord(toolId: string, payload: JsonObject = {}) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, 1, 'locked', $3, $4, $4)",
    [projectId, toolId, payload, "2027-01-06T09:00:00Z"]
  )
}

async function open() {
  return (await availableTools(database, projectId)).filter((each) =>
    each.toolId.startsWith("D7.")
  )
}

const raw = (partNumber: string, quantity = 12): JsonObject => ({
  partNumber,
  description: "Main Frame Tubing",
  specification: "Stainless Steel 304",
  quantity,
  unit: "Meters",
})

const component = (partNumber: string): JsonObject => ({
  partNumber,
  description: "Drive Motor",
  manufacturer: "WEG",
  quantity: 1,
  unit: "Units",
})

const complete: JsonObject = {
  rawMaterials: [raw("RM-001"), raw("RM-002", 2)],
  components: [component("CT-001")],
  bomSynced: "Yes",
}

async function draft(values: JsonObject) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "D7.1",
      cycle: 1,
      values,
    },
  })
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors
    }

    throw error
  }

  throw new Error("Expected a refusal")
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  projectId = await addProject()
  ae = await addPerson("Fiifi Acquah", ["AE"])
  le = await addPerson("Kojo Antwi", ["LE"])
  await addRecord("D6.11")
})

afterAll(async () => {
  await database.pool.end()
})

describe("D7.1 final CAD bill of materials", () => {
  it("opens Workbook 7 once D6.11 locks on Tier 1, and once T3.D4.8a locks on Tier 3", async () => {
    expect(await open()).toEqual([{ toolId: "D7.1", cycle: 1 }])

    projectId = await addProject()

    expect(await open()).toEqual([])

    projectId = await addProject("Tier_3")

    expect(await open()).toEqual([])

    await addRecord("T3.D4.8a")

    expect(await open()).toEqual([{ toolId: "D7.1", cycle: 1 }])
  })

  it("lets the AE write it and the LE approve it; the client, PM, LD, FO, HE, PO and CR read it", async () => {
    expect(await can(database, ae, projectId, "D7.1", "write")).toBe(true)
    expect(await can(database, le, projectId, "D7.1", "approve")).toBe(true)
    expect(await can(database, le, projectId, "D7.1", "write")).toBe(false)

    for (const role of [
      "Client",
      "PM",
      "LD",
      "FO",
      "HE",
      "PO",
      "CR",
    ] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.1", "write")).toBe(
        false
      )
    }

    const workshop = await addPerson("Yaw Boateng", ["WS"])

    expect(await can(database, workshop, projectId, "D7.1", "read")).toBe(false)
  })

  it("refuses Submit while a part number repeats, across or within the tables, naming the rows", async () => {
    const record = await draft({
      ...complete,
      rawMaterials: [raw("RM-001"), raw("rm-001 ")],
      components: [component("RM-001")],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae },
          input: { recordId: record.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "components",
          row: 0,
          column: "partNumber",
          message:
            "Component 3.1: the same Part Number as Raw material 2.1, Raw material 2.2",
        }),
        expect.objectContaining({
          field: "rawMaterials",
          row: 1,
          message: expect.stringContaining(
            "Raw material 2.2: the same Part Number as"
          ),
        }),
      ])
    )
  })

  it("refuses a quantity of 0, and Submit while 4.0 is No", async () => {
    expect(
      await refusal(draft({ ...complete, rawMaterials: [raw("RM-001", 0)] }))
    ).toEqual([
      expect.objectContaining({
        field: "rawMaterials",
        message: expect.stringContaining("Must be more than 0"),
      }),
    ])

    const record = await draft({ ...complete, bomSynced: "No" })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "bomSynced",
        message: "Answer Yes once the BOM matches the locked D6.10 design",
      }),
    ])
  })

  it("submits, telling the LE, who signs to lock it", async () => {
    const record = await draft(complete)

    const submitted = await submitRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")
    expect(
      (await listNotifications(database, le)).map((each) => each.kind)
    ).toContain("signature_needed")

    const values = await billOfMaterialsValues(
      database,
      projectId,
      { id: submitted.id, state: "submitted", payload: submitted.payload },
      undefined
    )

    await addPerson("Ama Owusu", ["PM"])

    // The LE, who approves it, is named as checker before signing.
    expect(
      (await getDocumentControl(database, le, record.id)).checkedBy
    ).toMatchObject({ personId: le, role: "LE" })
    expect(values).toMatchObject({ extractedBy: "Fiifi Acquah" })
    expect(values.extractionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const locked = await signField({
      ctx: { database, actor: le },
      input: { recordId: record.id, fieldKey: "leSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      (
        await billOfMaterialsValues(
          database,
          projectId,
          { id: locked.id, state: "locked", payload: locked.payload },
          undefined
        )
      ).signedDate
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("prints both tables and the handover in the PDF", () => {
    const titles = sectionsOf(d71, complete).map((section) => section.title)

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 BOM metadata",
        "2.0 Raw materials",
        "3.0 Off-the-shelf (COTS) components",
        "4.0 Engineering handover",
      ])
    )
  })
})
