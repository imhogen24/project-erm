import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { orderCells, orderSums, partNumberOf } from "@/lib/purchase-order"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can, PermissionDeniedError } from "@imhogen/engine/permissions"
import { purchaseOrderValues } from "@/server/procurement/purchase-order"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { getRecord } from "@imhogen/engine/records/get-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { allTools } from "@/workbooks"

import { d75 } from "./d7-5"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const STEEL = "Raw Materials (Steel, Plastics)"

const SENSORS = "COTS - Electronics & Sensors"

const VENDORS = ["Kumasi Steel Works", "Tema Metals Ltd", "Accra Steel Supply"]

const QUOTES = [18500, 16200, 17900]

let projectId: string

let po: string

let fo: string

let he: string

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
    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function addRecord(
  toolId: string,
  payload: JsonObject = {},
  cycle = 1,
  state = "locked"
) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id",
    [projectId, toolId, cycle, state, payload, "2027-01-06T09:00:00Z"]
  )

  return rows[0]!.id
}

// A Tier 1 project with D7.2's categories and three locked steel RFQs,
// whose D7.4 comparison, with Tema Metals Ltd picked, waits for the HE.
async function atComparison() {
  projectId = await addProject()

  await addRecord("D6.11")
  await addRecord("D7.1")
  await addRecord("D7.2", {
    categories: [STEEL, SENSORS].map((category) => ({ category })),
  })

  for (const [index, vendorName] of VENDORS.entries()) {
    await addRecord(
      "D7.3",
      {
        category: STEEL,
        rfqNumber: `IMHO-RFQ27-00${index + 1}`,
        vendorName,
        deliveryLocation: "Plant 2, Suame",
        items: [
          {
            part: "RM-001: Main Frame Tubing",
            description: "Main Frame Tubing - Stainless Steel 304",
            quantity: 12,
            uom: "Meters",
          },
          {
            part: "RM-002: Hopper Sheet",
            description: "Hopper Sheet - Stainless Steel 304",
            quantity: 2,
            uom: "Sheets",
          },
        ],
      },
      index + 1
    )
  }

  po = await addPerson("Kofi Mensah", ["PO"])
  fo = await addPerson("Efua Sarpong", ["FO"])
  he = await addPerson("Ama Boateng", ["HE"])

  return addRecord(
    "D7.4",
    {
      category: STEEL,
      targetItem: STEEL,
      vendors: VENDORS.map((vendorName, index) => ({
        rfqNumber: `IMHO-RFQ27-00${index + 1}`,
        vendorName,
        totalPrice: QUOTES[index]!,
        leadTime: 10,
        paymentTerms: `Terms of ${vendorName}`,
      })),
      selectedVendor: "Tema Metals Ltd",
      justification: "Lowest price.",
      readyForOrder: "Yes",
    },
    1,
    "submitted"
  )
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

async function order(): Promise<ToolRecord> {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D7.5'",
    [projectId]
  )

  return getRecord({
    ctx: { database, actor: po },
    input: { recordId: rows[0]!.id },
  })
}

async function save(actor: string, values: JsonObject) {
  const current = await order()

  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D7.5",
      cycle: current.cycle,
      values,
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

// The order's lines as the PO prices them.
function priced(prices: [number, number]): JsonObject[] {
  return [
    {
      description: "Main Frame Tubing - Stainless Steel 304",
      partNumber: "RM-001",
      quantity: 12,
      uom: "Meters",
      unitPrice: prices[0],
    },
    {
      description: "Hopper Sheet - Stainless Steel 304",
      partNumber: "RM-002",
      quantity: 2,
      uom: "Sheets",
      unitPrice: prices[1],
    },
  ]
}

const shown = (record: ToolRecord) =>
  purchaseOrderValues(
    database,
    projectId,
    { id: record.id, state: record.state, payload: record.payload },
    "Kofi Mensah"
  )

let comparison: string

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  comparison = await atComparison()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D7.5 approved purchase order", () => {
  it("adds up its lines and reads part numbers from D7.1 picks", () => {
    expect(partNumberOf("RM-001: Main Frame Tubing")).toBe("RM-001")
    expect(partNumberOf("RM-009")).toBe("RM-009")

    const values = { lines: priced([1000, 2000]), vat: 200 }

    expect(orderSums(values)).toEqual({
      subtotal: 16000,
      vat: 200,
      total: 16200,
    })
    expect(
      orderCells({ ...values, approvedQuote: "GHS 16,000.00" })
    ).toMatchObject({
      subtotal: "GHS 16,000.00",
      grandTotal: "GHS 16,200.00",
      overQuote: expect.stringContaining("GHS 200.00 over"),
    })
  })

  it("starts, numbered, for the selected vendor when its comparison locks, and is never raised by hand", async () => {
    await expect(
      raiseRecord(database, po, projectId, "D7.5", STEEL)
    ).rejects.toBeInstanceOf(ToolNotAvailableError)

    await signField({
      ctx: { database, actor: he },
      input: { recordId: comparison, fieldKey: "heSignature" },
    })

    const started = await order()

    expect(started.state).toBe("draft")
    expect(started.payload).toMatchObject({
      category: STEEL,
      poNumber: expect.stringMatching(/^IMHO-PO\d{2}-001$/),
      vendorName: "Tema Metals Ltd",
      deliveryAddress: "Plant 2, Suame",
      paymentTerms: "Terms of Tema Metals Ltd",
      lines: [
        {
          description: "Main Frame Tubing - Stainless Steel 304",
          partNumber: "RM-001",
          quantity: 12,
          uom: "Meters",
        },
        {
          description: "Hopper Sheet - Stainless Steel 304",
          partNumber: "RM-002",
          quantity: 2,
          uom: "Sheets",
        },
      ],
    })

    const list = await recordListOf(database, po, projectId, "D7.5")

    expect(list.raisable).toBeNull()
    expect(list.groups).toEqual([
      {
        raisedFor: STEEL,
        records: [
          expect.objectContaining({
            state: "draft",
            values: [
              { label: "PO Number", value: started.payload.poNumber },
              { label: "Vendor Name", value: "Tema Metals Ltd" },
              { label: "Grand Total", value: "" },
            ],
          }),
        ],
      },
    ])

    await expect(
      raiseRecord(database, po, projectId, "D7.5", STEEL)
    ).rejects.toBeInstanceOf(ToolNotAvailableError)
  })

  it("refuses a Grand Total over the approved quote, then goes to the FO and is sent", async () => {
    await signField({
      ctx: { database, actor: he },
      input: { recordId: comparison, fieldKey: "heSignature" },
    })

    const base = {
      vendorName: "Tema Metals Ltd",
      deliveryAddress: "Plant 2, Suame",
      expectedDelivery: "2027-06-20",
    }

    const over = await save(po, { ...base, lines: priced([1100, 2000]) })

    expect(await shown(over)).toMatchObject({
      issuedBy: "Kofi Mensah",
      subtotal: "GHS 17,200.00",
      grandTotal: "GHS 17,200.00",
      approvedQuote: "GHS 16,200.00",
      overQuote: expect.stringContaining("GHS 1,000.00 over"),
    })

    expect(
      (
        await refusal(
          submitRecord({
            ctx: { database, actor: po },
            input: { recordId: over.id },
          })
        )
      ).map((each) => each.message)
    ).toEqual([expect.stringContaining("over the GHS 16,200.00 quote")])

    // Only D7.4's vendor, and no negative VAT/Tax.
    await save(po, {
      ...base,
      vendorName: "Accra Steel Supply",
      lines: priced([1000, 2000]),
      vat: -100,
    })

    expect(
      (
        await refusal(
          submitRecord({
            ctx: { database, actor: po },
            input: { recordId: over.id },
          })
        )
      ).map((each) => each.field)
    ).toEqual(["vendorName", "vat"])

    await save(po, { ...base, lines: priced([1000, 2000]), vat: 200 })

    const submitted = await submitRecord({
      ctx: { database, actor: po },
      input: { recordId: over.id },
    })

    expect(submitted.payload).toMatchObject({
      grandTotal: "GHS 16,200.00",
      lines: [
        expect.objectContaining({ totalPrice: 12000 }),
        expect.objectContaining({ totalPrice: 4000 }),
      ],
    })
    expect(
      (await listNotifications(database, fo)).map((each) => each.kind)
    ).toContain("signature_needed")

    // The PO confirms it was sent only after the FO signs.
    await expect(
      signField({
        ctx: { database, actor: po },
        input: { recordId: submitted.id, fieldKey: "dispatchSignature" },
      })
    ).rejects.toThrow()

    expect(
      new Set(
        (
          await refusal(
            signField({
              ctx: { database, actor: fo },
              input: { recordId: submitted.id, fieldKey: "foSignature" },
            })
          )
        ).map((each) => each.field)
      )
    ).toEqual(new Set(["fundsReleased"]))

    await save(fo, { fundsReleased: "Yes" })

    const approved = await signField({
      ctx: { database, actor: fo },
      input: { recordId: submitted.id, fieldKey: "foSignature" },
    })

    expect(approved.state).toBe("approved")
    expect((await shown(approved)).dateIssued).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const sent = await signField({
      ctx: { database, actor: po },
      input: { recordId: submitted.id, fieldKey: "dispatchSignature" },
    })

    expect(sent.state).toBe("locked")
    expect((await shown(sent)).dispatchTime).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/
    )

    const titles = sectionsOf(d75, {
      ...sent.payload,
      ...(await shown(sent)),
    }).map((section) => section.title)

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 PO metadata",
        "2.0 Authorized order line items",
        "3.0 Payment & delivery instructions",
        "4.0 Internal authorization & dispatch",
      ])
    )
  })

  it("is read by the PM, HE and CR, and hidden from everyone else", async () => {
    await signField({
      ctx: { database, actor: he },
      input: { recordId: comparison, fieldKey: "heSignature" },
    })

    expect(await can(database, he, projectId, "D7.5", "read")).toBe(true)
    expect(await can(database, he, projectId, "D7.5", "write")).toBe(false)

    for (const role of ["PM", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.5", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.5", "write")).toBe(
        false
      )
      expect(
        (await recordListOf(database, reader, projectId, "D7.5")).groups
      ).toHaveLength(1)
    }

    expect(await can(database, fo, projectId, "D7.5", "approve")).toBe(true)

    const engineer = await addPerson("Engineer Yaw", ["LE"])

    await expect(
      recordListOf(database, engineer, projectId, "D7.5")
    ).rejects.toBeInstanceOf(PermissionDeniedError)
  })
})
