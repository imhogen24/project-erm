import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { quotesShort } from "@/lib/vendor-selection"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can, PermissionDeniedError } from "@imhogen/engine/permissions"
import { vendorSelectionValues } from "@/server/procurement/vendor-selection"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { recordRowPreviews } from "@imhogen/engine/records/record-rows"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d74 } from "./d7-4"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const STEEL = "Raw Materials (Steel, Plastics)"

const SENSORS = "COTS - Electronics & Sensors"

const VENDORS = ["Kumasi Steel Works", "Tema Metals Ltd", "Accra Steel Supply"]

let projectId: string

let po: string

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
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, $4, $5, $6, $6)",
    [projectId, toolId, cycle, state, payload, "2027-01-06T09:00:00Z"]
  )
}

// A locked D7.3 RFQ for the category, numbered by its cycle.
async function addRfq(cycle: number, category: string, vendorName: string) {
  await addRecord(
    "D7.3",
    {
      category,
      rfqNumber: `IMHO-RFQ27-00${cycle}`,
      vendorName,
    },
    cycle
  )
}

// A Tier 1 project in procurement with D7.2's categories locked.
async function atSelection() {
  projectId = await addProject()

  await addRecord("D6.11")
  await addRecord("D7.1")
  await addRecord("D7.2", {
    categories: [STEEL, SENSORS].map((category) => ({ category })),
  })

  po = await addPerson("Kofi Mensah", ["PO"])
  he = await addPerson("Ama Boateng", ["HE"])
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

async function save(person: string, cycle: number, values: JsonObject) {
  const [row] = (
    await database.pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM tool_records WHERE project_id = $1 AND tool_id = 'D7.4' AND cycle = $2",
      [projectId, cycle]
    )
  ).rows

  return saveDraft({
    ctx: { database, actor: person },
    input: {
      projectId,
      toolId: "D7.4",
      cycle,
      values,
      expectedUpdatedAt: row?.updated_at,
    },
  })
}

// The quotes as the PO types them, under each RFQ's number.
function quotes(totals: number[]): JsonObject[] {
  return totals.map((totalPrice, index) => ({
    rfqNumber: `IMHO-RFQ27-00${index + 1}`,
    totalPrice,
    leadTime: 10 + index,
    paymentTerms: "50% advance",
  }))
}

const award: JsonObject = {
  targetItem: STEEL,
  selectedVendor: "Tema Metals Ltd",
  justification: "Lowest price with a 12-month warranty.",
  readyForOrder: "Yes",
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await atSelection()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D7.4 vendor selection matrix", () => {
  it("opens once an RFQ locks, for a category with a locked RFQ and no comparison", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).map((each) => each.toolId)

    expect(await open()).not.toContain("D7.4")
    await expect(
      raiseRecord(database, po, projectId, "D7.4", STEEL)
    ).rejects.toBeInstanceOf(ToolNotAvailableError)

    await addRecord("D7.3", { category: SENSORS }, 1, "draft")
    await addRfq(2, STEEL, VENDORS[0]!)

    expect(await open()).toContain("D7.4")
    expect(
      (await recordListOf(database, po, projectId, "D7.4")).raisable
    ).toEqual([STEEL])

    expect(
      (
        await refusal(raiseRecord(database, po, projectId, "D7.4", SENSORS))
      ).map((each) => each.field)
    ).toEqual(["category"])

    expect(await raiseRecord(database, po, projectId, "D7.4", STEEL)).toBe(1)

    const list = await recordListOf(database, po, projectId, "D7.4")

    expect(list.raisable).toBeNull()
    expect(list.groups.map((group) => group.raisedFor)).toEqual([STEEL])
    expect(list.groups[0]!.records[0]!.values).toEqual([
      { label: "Target Item / Category", value: STEEL },
      { label: "Selected Vendor", value: "" },
    ])
    await expect(
      raiseRecord(database, po, projectId, "D7.4", STEEL)
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it("has one vendor row per locked RFQ of the category, with its PDF", async () => {
    for (const [index, vendor] of VENDORS.entries()) {
      await addRfq(index + 1, STEEL, vendor)
    }

    await addRfq(4, SENSORS, "Accra Sensors Ltd")
    await addRecord(
      "D7.3",
      { category: STEEL, rfqNumber: "IMHO-RFQ27-005", vendorName: "Draft Co" },
      5,
      "draft"
    )

    await raiseRecord(database, po, projectId, "D7.4", STEEL)

    const saved = await save(po, 1, { vendors: quotes([18500]) })

    const values = await vendorSelectionValues(
      database,
      projectId,
      { id: saved.id, state: saved.state, payload: saved.payload },
      "Kofi Mensah"
    )

    expect(values.procurementOfficer).toBe("Kofi Mensah")
    expect(values.vendors).toEqual([
      expect.objectContaining({
        rfqNumber: "IMHO-RFQ27-001",
        vendorName: VENDORS[0],
        totalPrice: 18500,
      }),
      expect.objectContaining({ vendorName: VENDORS[1] }),
      expect.objectContaining({ vendorName: VENDORS[2] }),
    ])

    expect(values.quotesNeeded).toEqual(
      expect.stringContaining("price 2 more vendors in 2.0")
    )

    expect(
      await recordRowPreviews(database, projectId, "D7.4", values)
    ).toEqual([
      ["vendors.0.rfq", { tool: "D7.3", cycle: 1 }],
      ["vendors.1.rfq", { tool: "D7.3", cycle: 2 }],
      ["vendors.2.rfq", { tool: "D7.3", cycle: 3 }],
    ])
  })

  it("needs three priced vendors once a quote is over GHS 5,000", async () => {
    const quote = (vendor: string, total: number) => ({ vendor, total })

    expect(quotesShort([quote("A", 4000), quote("B", 4500)])).toBe(0)
    expect(quotesShort([quote("A", 18500), quote("B", 9000)])).toBe(1)
    expect(
      quotesShort([quote("A", 18500), quote("B", 9000), quote("C", 8000)])
    ).toBe(0)
    // Three RFQs to one vendor count once.
    expect(
      quotesShort([quote("A", 6000), quote("A", 6500), quote("A", 7000)])
    ).toBe(2)

    await addRfq(1, STEEL, VENDORS[0]!)
    await addRfq(2, STEEL, VENDORS[1]!)
    await raiseRecord(database, po, projectId, "D7.4", STEEL)

    const draft = await save(po, 1, {
      vendors: quotes([18500, 9000]),
      ...award,
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: po },
        input: { recordId: draft.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "vendors",
        message: expect.stringContaining("lock an RFQ to 1 more vendor"),
      }),
    ])
  })

  it("submits a complete comparison to the HE, who signs it locked", async () => {
    for (const [index, vendor] of VENDORS.entries()) {
      await addRfq(index + 1, STEEL, vendor)
    }

    await raiseRecord(database, po, projectId, "D7.4", STEEL)

    const draft = await save(po, 1, {
      vendors: quotes([18500, 16200]),
      ...award,
      readyForOrder: "No",
    })

    expect(
      (
        await refusal(
          submitRecord({
            ctx: { database, actor: po },
            input: { recordId: draft.id },
          })
        )
      ).map((each) => each.field)
    ).toEqual(["readyForOrder"])

    // The third RFQ's vendor was never priced.
    await save(po, 1, { vendors: quotes([18500, 16200]), ...award })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: po },
        input: { recordId: draft.id },
      })
    )

    expect(errors.map((each) => [each.field, each.row, each.column])).toEqual(
      expect.arrayContaining([
        ["vendors", undefined, undefined],
        ["vendors", 2, "totalPrice"],
        ["vendors", 2, "leadTime"],
      ])
    )

    await save(po, 1, {
      vendors: quotes([18500, 16200, 17900]),
      ...award,
      selectedVendor: "Someone Else",
    })

    expect(
      (
        await refusal(
          submitRecord({
            ctx: { database, actor: po },
            input: { recordId: draft.id },
          })
        )
      ).map((each) => each.field)
    ).toEqual(["selectedVendor"])

    await save(po, 1, { vendors: quotes([18500, 16200, 17900]), ...award })

    const submitted = await submitRecord({
      ctx: { database, actor: po },
      input: { recordId: draft.id },
    })

    expect(
      (await listNotifications(database, he)).map((each) => each.kind)
    ).toContain("signature_needed")

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")

    const values = await vendorSelectionValues(
      database,
      projectId,
      { id: locked.id, state: locked.state, payload: locked.payload },
      undefined
    )

    expect(values.signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(values.quotesNeeded).toBe("")

    // An RFQ locked after the HE signed never changes what was signed.
    await addRfq(4, STEEL, "Late Steel Co")

    const later = await vendorSelectionValues(
      database,
      projectId,
      { id: locked.id, state: locked.state, payload: locked.payload },
      undefined
    )

    expect(later.vendors).toEqual(values.vendors)
    expect(values.vendors).toEqual([
      expect.objectContaining({ selected: "" }),
      expect.objectContaining({ selected: "Yes" }),
      expect.objectContaining({ selected: "" }),
    ])

    const titles = sectionsOf(d74, { ...locked.payload, ...values }).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Analysis metadata",
        "2.0 Vendor comparison",
        "3.0 Award justification",
        "4.0 Approval routing",
      ])
    )
  })

  it("is read by the PM, LE, FO and CR, and hidden from everyone else", async () => {
    await addRfq(1, STEEL, VENDORS[0]!)
    await raiseRecord(database, po, projectId, "D7.4", STEEL)

    for (const role of ["PM", "LE", "FO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.4", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.4", "write")).toBe(
        false
      )
      expect(
        (await recordListOf(database, reader, projectId, "D7.4")).groups
      ).toHaveLength(1)
    }

    const engineer = await addPerson("Engineer Yaw", ["AE"])

    await expect(
      recordListOf(database, engineer, projectId, "D7.4")
    ).rejects.toBeInstanceOf(PermissionDeniedError)
  })
})
