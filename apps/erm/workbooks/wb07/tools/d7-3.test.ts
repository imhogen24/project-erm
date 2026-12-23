import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { requestForQuotationValues } from "@/server/procurement/request-for-quotation"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { pickedMapsOf } from "@imhogen/engine/records/options-from"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d73 } from "./d7-3"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const STEEL = "Raw Materials (Steel, Plastics)"

const SENSORS = "COTS - Electronics & Sensors"

let projectId: string

let po: string

async function addProject() {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [requestId]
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

const bom: JsonObject = {
  rawMaterials: [
    {
      partNumber: "RM-01",
      description: "Mild steel square tube",
      specification: "50x50x3mm",
      quantity: 12,
      unit: "Meters",
    },
  ],
  components: [
    {
      partNumber: "CP-01",
      description: "Load cell",
      technicalSpecs: "50 kg, IP67",
      quantity: 2,
      unit: "Pieces",
    },
  ],
}

// A Tier 1 project in procurement, with D7.1's parts and D7.2's
// categories locked.
async function atQuotation() {
  projectId = await addProject()

  await addRecord("D6.11")
  await addRecord("D7.1", bom)
  await addRecord("D7.2", {
    categories: [STEEL, SENSORS].map((category) => ({
      category,
      items: 1,
      budget: 1000,
    })),
  })

  po = await addPerson("Kofi Mensah", ["PO"])
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors.map((each) => each.field)
    }

    throw error
  }

  throw new Error("Expected a refusal")
}

async function save(cycle: number, values: JsonObject) {
  const [row] = (
    await database.pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM tool_records WHERE project_id = $1 AND tool_id = 'D7.3' AND cycle = $2",
      [projectId, cycle]
    )
  ).rows

  return saveDraft({
    ctx: { database, actor: po },
    input: {
      projectId,
      toolId: "D7.3",
      cycle,
      values,
      expectedUpdatedAt: row?.updated_at,
    },
  })
}

const complete: JsonObject = {
  quoteDeadline: "2027-02-01",
  requiredDate: "2027-03-01",
  deliveryLocation: "IMHOGEN HQ, Kumasi",
  vendorName: "Kumasi Steel Works",
  items: [
    {
      part: "RM-01: Mild steel square tube",
      description: "Mild steel square tube - 50x50x3mm",
      quantity: 12,
      uom: "Meters",
    },
  ],
  terms: [{ term: "Quotes must be valid for a minimum of 14 days." }],
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await atQuotation()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D7.3 request for quotation", () => {
  it("opens once D7.2 locks, and not before", async () => {
    await database.pool.query(
      "DELETE FROM tool_records WHERE project_id = $1 AND tool_id = 'D7.2'",
      [projectId]
    )

    const open = async () =>
      (await availableTools(database, projectId)).map((each) => each.toolId)

    expect(await open()).not.toContain("D7.3")
    await expect(
      raiseRecord(database, po, projectId, "D7.3", STEEL)
    ).rejects.toBeInstanceOf(ToolNotAvailableError)

    await addRecord("D7.2", { categories: [{ category: STEEL }] })

    expect(await open()).toContain("D7.3")
  })

  it("raises many RFQs, each with its own number and category", async () => {
    const cycles = [
      await raiseRecord(database, po, projectId, "D7.3", STEEL),
      await raiseRecord(database, po, projectId, "D7.3", STEEL),
      await raiseRecord(database, po, projectId, "D7.3", STEEL),
      await raiseRecord(database, po, projectId, "D7.3", SENSORS),
    ]

    expect(cycles).toEqual([1, 2, 3, 4])

    const { rows } = await database.pool.query<{ payload: JsonObject }>(
      "SELECT payload FROM tool_records WHERE project_id = $1 AND tool_id = 'D7.3' ORDER BY cycle",
      [projectId]
    )

    const numbers = rows.map((row) => row.payload.rfqNumber)

    expect(new Set(numbers).size).toBe(4)
    expect(
      numbers.every((each) => /^IMHO-RFQ\d{2}-\d{3}$/.test(String(each)))
    ).toBe(true)
    expect(rows.map((row) => row.payload.category)).toEqual([
      STEEL,
      STEEL,
      STEEL,
      SENSORS,
    ])
    expect(rows[0]!.payload.deliveryLocation).toBe("IMHOGEN HQ, Kumasi")
    expect(rows[0]!.payload.terms).toHaveLength(4)
  })

  it("refuses a category that is not one of D7.2's", async () => {
    expect(
      await refusal(raiseRecord(database, po, projectId, "D7.3", "Paint"))
    ).toEqual(["category"])
  })

  it("keeps the category and number when the PO saves", async () => {
    await raiseRecord(database, po, projectId, "D7.3", SENSORS)

    const saved = await save(1, { vendorName: "Accra Sensors Ltd" })

    expect(saved.payload.category).toBe(SENSORS)
    expect(saved.payload.rfqNumber).toMatch(/^IMHO-RFQ/)
    expect(await refusal(save(1, { category: STEEL }))).toEqual(["category"])
  })

  it("starts an item's description, quantity and unit from the D7.1 part", async () => {
    const maps = (await pickedMapsOf(database, projectId, "D7.3")).get("items")!

    expect(maps.get("description")).toEqual({
      "RM-01: Mild steel square tube": "Mild steel square tube - 50x50x3mm",
      "CP-01: Load cell": "Load cell - 50 kg, IP67",
    })
    expect(maps.get("quantity")).toEqual({
      "RM-01: Mild steel square tube": 12,
      "CP-01: Load cell": 2,
    })
    expect(maps.get("uom")).toEqual({
      "RM-01: Mild steel square tube": "Meters",
      "CP-01: Load cell": "Pieces",
    })
  })

  it("signs only a complete RFQ, which locks it", async () => {
    await raiseRecord(database, po, projectId, "D7.3", STEEL)

    const draft = await save(1, { quoteDeadline: "2027-02-01" })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: po },
          input: { recordId: draft.id, fieldKey: "poSignature" },
        })
      )
    ).toEqual(expect.arrayContaining(["requiredDate", "vendorName", "items"]))

    await save(1, complete)

    const signed = await signField({
      ctx: { database, actor: po },
      input: { recordId: draft.id, fieldKey: "poSignature" },
    })

    expect(signed.state).toBe("locked")

    const values = await requestForQuotationValues(
      database,
      { id: signed.id, state: signed.state, payload: signed.payload },
      undefined
    )

    expect(values.issuedBy).toBe("Kofi Mensah")
    expect(values.dateIssued).toBe(values.signedDate)
    expect(String(values.dateIssued)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("lists the RFQs grouped by category for the PM, LE, FO and CR", async () => {
    await raiseRecord(database, po, projectId, "D7.3", SENSORS)
    await raiseRecord(database, po, projectId, "D7.3", STEEL)
    await save(2, { vendorName: "Kumasi Steel Works" })

    const list = await recordListOf(database, po, projectId, "D7.3")

    expect(list.raisable).toEqual([STEEL, SENSORS])
    expect(list.groups.map((group) => group.raisedFor)).toEqual([
      STEEL,
      SENSORS,
    ])
    expect(list.groups[0]!.records[0]).toMatchObject({
      cycle: 2,
      state: "draft",
      values: [
        { label: "RFQ Number", value: expect.stringMatching(/^IMHO-RFQ/) },
        { label: "Vendor Name", value: "Kumasi Steel Works" },
      ],
    })

    for (const role of ["PM", "LE", "FO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.3", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.3", "write")).toBe(
        false
      )

      const read = await recordListOf(database, reader, projectId, "D7.3")

      expect(read.raisable).toBeNull()
      expect(read.groups).toHaveLength(2)
    }

    const engineer = await addPerson("Engineer Yaw", ["AE"])

    await expect(
      recordListOf(database, engineer, projectId, "D7.3")
    ).rejects.toBeInstanceOf(PermissionDeniedError)
    await expect(
      raiseRecord(database, engineer, projectId, "D7.3", STEEL)
    ).rejects.toBeInstanceOf(PermissionDeniedError)
  })

  it("prints the items with the vendor's price columns blank", async () => {
    await raiseRecord(database, po, projectId, "D7.3", STEEL)

    const record = await getRecord({
      ctx: { database, actor: po },
      input: { recordId: (await save(1, complete)).id },
    })

    const titles = sectionsOf(d73, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 RFQ metadata",
        "2.0 Vendor information",
        "3.0 Item specifications (To be priced by vendor)",
        "4.0 Standard IMHOGEN terms & conditions",
        "5.0 Dispatch tracking",
      ])
    )

    const items = d73.fields.find((field) => field.key === "items")!

    expect(
      items.type === "table" &&
        items.columns
          .filter((column) => column.systemFilled)
          .map((column) => column.key)
    ).toEqual(["unitPrice", "totalPrice", "leadTime"])
    expect(record.payload.items).toEqual([
      expect.not.objectContaining({ unitPrice: expect.anything() }),
    ])
  })
})
