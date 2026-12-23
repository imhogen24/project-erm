import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  HANDOVER_PHASE,
  PROCUREMENT_PHASE,
  ledgerStart,
} from "@/lib/inventory-ledger"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import {
  inventoryLedgerStart,
  inventoryLedgerValues,
} from "@/server/procurement/inventory-ledger"
import { recordRowPreviews } from "@imhogen/engine/records/record-rows"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { allTools } from "@/workbooks"

import { d77 } from "./d7-7"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const STEEL = "Raw Materials (Steel, Plastics)"

const MOTORS = "Electrical (Motors, Wiring)"

const TUBING = "Main Frame Tubing - Stainless Steel 304"

const SHEET = "Hopper Sheet - Stainless Steel 304"

const MOTOR = "Gear Motor 0.75 kW"

let projectId: string

let io: string

let lo: string

let pm: string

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

async function addRecord(toolId: string, payload: JsonObject, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5)",
    [projectId, toolId, cycle, payload, "2027-01-06T09:00:00Z"]
  )
}

// A locked delivery of the category: what came of each order line and
// what QA made of it.
function delivery(
  category: string,
  waybillNumber: string,
  lines: [description: string, owed: number, received: number, pass: boolean][]
): JsonObject {
  return {
    category,
    waybillNumber,
    dateReceived: "2027-06-10",
    items: lines.map(([description, owed, received], index) => ({
      sn: `2.${index + 1}`,
      description,
      qtyOrdered: owed,
      qtyReceived: received,
    })),
    inspection: lines.map(([description, , , pass], index) => ({
      sn: `2.${index + 1}`,
      description,
      qaStatus: pass ? "PASS" : "REJECT",
    })),
  }
}

// A Tier 1 project buying steel and motors, each sent on its own order.
// The steel arrived with one sheet rejected; the motors not yet.
async function atDeliveries() {
  projectId = await addProject()

  for (const tool of ["D6.11", "D7.1"]) {
    await addRecord(tool, {})
  }

  await addRecord("D7.2", {
    categories: [{ category: STEEL }, { category: MOTORS }],
  })

  await addRecord(
    "D7.5",
    {
      category: STEEL,
      poNumber: "IMHO-PO27-001",
      lines: [
        { description: TUBING, partNumber: "MF-304", quantity: 12, uom: "m" },
        { description: SHEET, partNumber: "HS-304", quantity: 2, uom: "pcs" },
      ],
    },
    1
  )
  await addRecord(
    "D7.5",
    {
      category: MOTORS,
      poNumber: "IMHO-PO27-002",
      lines: [
        { description: MOTOR, partNumber: "GM-075", quantity: 1, uom: "pcs" },
      ],
    },
    2
  )

  await addRecord(
    "D7.6",
    delivery(STEEL, "WB-4471", [
      [TUBING, 12, 12, true],
      [SHEET, 2, 2, false],
    ]),
    1
  )

  io = await addPerson("Rebecca Ankrah", ["IO"])
  lo = await addPerson("Yaw Darko", ["LO"])
  pm = await addPerson("Ama Owusu", ["PM"])
}

async function motorsArrived() {
  await addRecord("D7.6", delivery(MOTORS, "WB-9001", [[MOTOR, 1, 1, true]]), 2)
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

async function save(record: ToolRecord | undefined, values: JsonObject) {
  const current = record
    ? await getRecord({
        ctx: { database, actor: io },
        input: { recordId: record.id },
      })
    : undefined

  return saveDraft({
    ctx: { database, actor: io },
    input: {
      projectId,
      toolId: "D7.7",
      cycle: 1,
      values,
      ...(current && { expectedUpdatedAt: current.updatedAt }),
    },
  })
}

const shown = (record: ToolRecord) =>
  inventoryLedgerValues(database, projectId, {
    id: record.id,
    state: record.state,
    payload: record.payload,
  })

const complete = {
  stagingLocation: "Bay 3, Fabrication Hall",
  stock: [
    {
      description: TUBING,
      partNumber: "MF-304",
      qtyAllocated: 12,
      unit: "m",
      binRef: "B3-01",
    },
    {
      description: MOTOR,
      partNumber: "GM-075",
      qtyAllocated: 1,
      unit: "pcs",
      binRef: "B3-02",
    },
  ],
  shortages: [
    {
      description: SHEET,
      partNumber: "HS-304",
      qtyMissing: 2,
      expectedDate: "2027-06-20",
      impact: "High - Cannot close the hopper without it",
    },
  ],
  criticalInStock: "Yes",
  withdrawalAuthorized: "Yes",
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await atDeliveries()
})

afterAll(async () => {
  await database.pool.end()
})

describe("where the ledger starts", () => {
  it("allocates what passed and lists what is still owed, line by line", () => {
    const start = ledgerStart([
      {
        order: {
          lines: [
            {
              description: TUBING,
              partNumber: "MF-304",
              quantity: 12,
              uom: "m",
            },
            {
              description: SHEET,
              partNumber: "HS-304",
              quantity: 2,
              uom: "pcs",
            },
          ],
        },
        deliveries: [
          delivery(STEEL, "WB-1", [
            [TUBING, 12, 7, true],
            [SHEET, 2, 2, false],
          ]),
          delivery(STEEL, "WB-2", [[TUBING, 5, 5, true]]),
        ],
      },
    ])

    expect(start).toEqual({
      stock: [
        {
          description: TUBING,
          partNumber: "MF-304",
          qtyAllocated: 12,
          unit: "m",
        },
      ],
      shortages: [{ description: SHEET, partNumber: "HS-304", qtyMissing: 2 }],
    })
  })

  it("reads every category's sent order and locked deliveries", async () => {
    await motorsArrived()

    expect(await inventoryLedgerStart(database, projectId)).toEqual({
      stock: [
        {
          description: TUBING,
          partNumber: "MF-304",
          qtyAllocated: 12,
          unit: "m",
        },
        {
          description: MOTOR,
          partNumber: "GM-075",
          qtyAllocated: 1,
          unit: "pcs",
        },
      ],
      shortages: [{ description: SHEET, partNumber: "HS-304", qtyMissing: 2 }],
    })
  })
})

describe("D7.7 Updated Inventory Ledger & Handover", () => {
  it("opens only once every category has a locked delivery", async () => {
    await expect(save(undefined, complete)).rejects.toBeInstanceOf(
      ToolNotAvailableError
    )

    await motorsArrived()

    expect((await save(undefined, complete)).state).toBe("draft")
  })

  it("shows each locked delivery with its report, and the officer and phase", async () => {
    await motorsArrived()

    const record = await save(undefined, complete)
    const values = await shown(record)

    expect(values).toMatchObject({
      inventoryOfficer: "Rebecca Ankrah",
      projectName: "Meat Slicer",
      currentPhase: PROCUREMENT_PHASE,
      inspections: [
        { category: STEEL, waybillNumber: "WB-4471" },
        { category: MOTORS, waybillNumber: "WB-9001" },
      ],
    })
    expect(values.allocationDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    expect(
      await recordRowPreviews(database, projectId, "D7.7", values)
    ).toEqual([
      ["inspections.0.report", { tool: "D7.6", cycle: 1 }],
      ["inspections.1.report", { tool: "D7.6", cycle: 2 }],
    ])
  })

  it("refuses the signature until both handover answers are Yes", async () => {
    await motorsArrived()

    const record = await save(undefined, {
      ...complete,
      withdrawalAuthorized: "No",
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: io },
          input: { recordId: record.id, fieldKey: "ioSignature" },
        })
      )
    ).toEqual([expect.objectContaining({ field: "withdrawalAuthorized" })])
  })

  it("refuses Submit unsigned, or with an item given no bin", async () => {
    await motorsArrived()

    const record = await save(undefined, complete)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: io },
          input: { recordId: record.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "ioSignature" })])

    const binless = await save(record, {
      ...complete,
      stock: [{ ...complete.stock[0]!, binRef: "" }, complete.stock[1]!],
    })

    await signField({
      ctx: { database, actor: io },
      input: { recordId: binless.id, fieldKey: "ioSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: io },
          input: { recordId: binless.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "stock", row: 0, column: "binRef" }),
    ])
  })

  it("is approved by the LO, which locks it, hands it to fabrication and tells the team", async () => {
    await motorsArrived()

    const record = await save(undefined, complete)

    await signField({
      ctx: { database, actor: io },
      input: { recordId: record.id, fieldKey: "ioSignature" },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: io },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")
    expect(await can(database, io, projectId, "D7.7", "approve")).toBe(false)

    const locked = await approveRecord({
      ctx: { database, actor: lo },
      input: { recordId: submitted.id },
    })

    expect(locked.state).toBe("locked")

    const values = await shown(locked)

    expect(values.currentPhase).toBe(HANDOVER_PHASE)
    expect(values.signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    expect(
      (await listNotifications(database, pm)).map((each) => each.kind)
    ).toContain("lock_announced")

    const titles = sectionsOf(d77, { ...locked.payload, ...values }).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Ledger metadata",
        "2.0 Allocated project stock",
        "3.0 Shortage & backorder tracking",
        "4.0 Fabrication handover authorization",
      ])
    )
  })

  it("is read by the PM, LE, PO, QA and CR, and hidden from everyone else", async () => {
    for (const role of ["PM", "LE", "PO", "QA", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.7", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.7", "write")).toBe(
        false
      )
    }

    expect(await can(database, io, projectId, "D7.7", "write")).toBe(true)
    expect(await can(database, lo, projectId, "D7.7", "approve")).toBe(true)

    const finance = await addPerson("Finance Efua", ["FO"])

    expect(await can(database, finance, projectId, "D7.7", "read")).toBe(false)
  })
})
