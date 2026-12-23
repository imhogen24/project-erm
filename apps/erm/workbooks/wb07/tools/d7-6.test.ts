import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  inspectionProblems,
  isShort,
  owedLines,
} from "@/lib/incoming-inspection"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can, PermissionDeniedError } from "@imhogen/engine/permissions"
import { incomingInspectionValues } from "@/server/procurement/incoming-inspection"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { recordRowPreviews } from "@imhogen/engine/records/record-rows"
import { getRecord } from "@imhogen/engine/records/get-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { allTools } from "@/workbooks"

import { d76 } from "./d7-6"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const STEEL = "Raw Materials (Steel, Plastics)"

const TUBING = "Main Frame Tubing - Stainless Steel 304"

const SHEET = "Hopper Sheet - Stainless Steel 304"

let projectId: string

let po: string

let io: string

let qa: string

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

async function addRecord(
  toolId: string,
  payload: JsonObject = {},
  state = "locked"
) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, 1, $3, $4, $5, $5) RETURNING id",
    [projectId, toolId, state, payload, "2027-01-06T09:00:00Z"]
  )

  return rows[0]!.id
}

// A Tier 1 project whose D7.5 order to Tema Metals Ltd, for 12 m of tubing
// and 2 sheets, the FO has signed: it waits for the PO to send it.
async function atOrder() {
  projectId = await addProject()

  await addRecord("D6.11")
  await addRecord("D7.1")
  await addRecord("D7.2", { categories: [{ category: STEEL }] })
  await addRecord("D7.3", { category: STEEL, rfqNumber: "IMHO-RFQ27-001" })
  await addRecord("D7.4", {
    category: STEEL,
    selectedVendor: "Tema Metals Ltd",
  })

  po = await addPerson("Kofi Mensah", ["PO"])
  io = await addPerson("Rebecca Ankrah", ["IO"])
  qa = await addPerson("Mavis Hammond", ["QA"])
  pm = await addPerson("Ama Owusu", ["PM"])

  return addRecord(
    "D7.5",
    {
      category: STEEL,
      poNumber: "IMHO-PO27-001",
      vendorName: "Tema Metals Ltd",
      lines: [
        { description: TUBING, quantity: 12, unitPrice: 950 },
        { description: SHEET, quantity: 2, unitPrice: 2100 },
      ],
      fundsReleased: "Yes",
      foSignature: { signedBy: po, signedAt: "2027-06-02T11:00:00.000Z" },
    },
    "approved"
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

// The project's deliveries, oldest first.
async function deliveries(): Promise<ToolRecord[]> {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D7.6' ORDER BY cycle",
    [projectId]
  )

  return Promise.all(
    rows.map((row) =>
      getRecord({ ctx: { database, actor: io }, input: { recordId: row.id } })
    )
  )
}

async function save(actor: string, record: ToolRecord, values: JsonObject) {
  const current = await getRecord({
    ctx: { database, actor },
    input: { recordId: record.id },
  })

  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D7.6",
      cycle: current.cycle,
      values,
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

const shown = (record: ToolRecord) =>
  incomingInspectionValues(database, projectId, {
    id: record.id,
    state: record.state,
    payload: record.payload,
  })

let order: string

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  order = await atOrder()
})

afterAll(async () => {
  await database.pool.end()
})

describe("what an order still owes", () => {
  const lines = [
    { description: TUBING, quantity: 12 },
    { description: SHEET, quantity: 2 },
  ]

  const delivery = (
    received: [number, number],
    statuses: [string, string]
  ) => ({
    items: [
      { sn: "2.1", qtyReceived: received[0], qtyOrdered: 12 },
      { sn: "2.2", qtyReceived: received[1], qtyOrdered: 2 },
    ],
    inspection: [
      { sn: "2.1", qaStatus: statuses[0] },
      { sn: "2.2", qaStatus: statuses[1] },
    ],
  })

  it("is every line until a delivery passes it, numbered as the order", () => {
    expect(owedLines(lines, [])).toEqual([
      { sn: "2.1", description: TUBING, owed: 12 },
      { sn: "2.2", description: SHEET, owed: 2 },
    ])

    expect(owedLines(lines, [delivery([12, 2], ["PASS", "REJECT"])])).toEqual([
      { sn: "2.2", description: SHEET, owed: 2 },
    ])

    expect(owedLines(lines, [delivery([8, 2], ["PASS", "PASS"])])).toEqual([
      { sn: "2.1", description: TUBING, owed: 4 },
    ])

    expect(owedLines(lines, [delivery([12, 2], ["PASS", "PASS"])])).toEqual([])

    expect(
      owedLines(
        [{ description: TUBING, quantity: 0.8 }],
        [0.1, 0.7].map((qtyReceived) => ({
          items: [{ sn: "2.1", qtyReceived }],
          inspection: [{ sn: "2.1", qaStatus: "PASS" }],
        }))
      )
    ).toEqual([])
  })

  it("is short with a line received short or rejected", () => {
    expect(isShort(delivery([12, 2], ["PASS", "PASS"]))).toBe(false)
    expect(isShort(delivery([11, 2], ["PASS", "PASS"]))).toBe(true)
    expect(isShort(delivery([12, 2], ["PASS", "REJECT"]))).toBe(true)
  })

  it("asks QA to inspect each line received, give a rejection's reason and answer 3.0 Yes", () => {
    const fields = (payload: JsonObject) =>
      inspectionProblems(payload).map((problem) =>
        [problem.field, problem.column].filter(Boolean).join(".")
      )

    expect(
      fields({
        items: [
          { sn: "2.1", qtyReceived: 12, qtyOrdered: 12 },
          { sn: "2.2", qtyReceived: 0, qtyOrdered: 2 },
        ],
        inspection: [{ sn: "2.1", qaStatus: "REJECT" }],
        discrepancy: "No",
      })
    ).toEqual([
      "inspection.visualCondition",
      "inspection.specMatch",
      "inspection.notes",
      "discrepancy",
      "vendorNotified",
    ])
  })
})

describe("D7.6 incoming inspection report", () => {
  it("starts with the order's lines when the order is sent, and is never raised by hand", async () => {
    await signField({
      ctx: { database, actor: po },
      input: { recordId: order, fieldKey: "dispatchSignature" },
    })

    const [started] = await deliveries()

    expect(started?.state).toBe("draft")
    expect(started?.payload).toMatchObject({
      category: STEEL,
      items: [{ sn: "2.1" }, { sn: "2.2" }],
    })

    expect(await shown(started!)).toMatchObject({
      receivingQa: "Mavis Hammond",
      poNumber: "IMHO-PO27-001",
      items: [
        { sn: "2.1", description: TUBING, qtyOrdered: 12 },
        { sn: "2.2", description: SHEET, qtyOrdered: 2 },
      ],
      inspection: [
        { sn: "2.1", description: TUBING },
        { sn: "2.2", description: SHEET },
      ],
    })

    expect(
      await recordRowPreviews(database, projectId, "D7.6", {
        category: STEEL,
      })
    ).toEqual([["orderPreview", { tool: "D7.5", cycle: 1 }]])

    const list = await recordListOf(database, io, projectId, "D7.6")

    expect(list.raisable).toBeNull()
    expect(list.groups).toHaveLength(1)

    await expect(
      raiseRecord(database, io, projectId, "D7.6", STEEL)
    ).rejects.toBeInstanceOf(ToolNotAvailableError)
  })

  it("goes to QA, who passes one item and rejects the other, and starts a follow-up for what is still owed", async () => {
    await signField({
      ctx: { database, actor: po },
      input: { recordId: order, fieldKey: "dispatchSignature" },
    })

    const [delivery] = await deliveries()

    // QA cannot sign before the IO submits.
    await expect(
      signField({
        ctx: { database, actor: qa },
        input: { recordId: delivery!.id, fieldKey: "qaSignature" },
      })
    ).rejects.toThrow()

    await save(io, delivery!, {
      waybillNumber: "WB-4471",
      items: [
        { sn: "2.1", qtyReceived: 12 },
        { sn: "2.2", qtyReceived: -1 },
      ],
    })

    expect(
      (
        await refusal(
          submitRecord({
            ctx: { database, actor: io },
            input: { recordId: delivery!.id },
          })
        )
      ).map((error) => error.field)
    ).toContain("items")

    await save(io, delivery!, {
      waybillNumber: "WB-4471",
      items: [
        { sn: "2.1", qtyReceived: 12 },
        { sn: "2.2", qtyReceived: 2 },
      ],
    })

    const submitted = await submitRecord({
      ctx: { database, actor: io },
      input: { recordId: delivery!.id },
    })

    expect(submitted.payload).toMatchObject({
      dateReceived: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      items: [
        { sn: "2.1", description: TUBING, qtyOrdered: 12, qtyReceived: 12 },
        { sn: "2.2", description: SHEET, qtyOrdered: 2, qtyReceived: 2 },
      ],
    })

    // A rejection without its reason, or 3.0 left at No, cannot be signed.
    await save(qa, submitted, {
      inspection: [
        {
          sn: "2.1",
          visualCondition: "Good",
          specMatch: "Yes",
          qaStatus: "PASS",
        },
        {
          sn: "2.2",
          visualCondition: "Damaged Item",
          specMatch: "No",
          qaStatus: "REJECT",
        },
      ],
      discrepancy: "No",
      handover: "Yes",
    })

    const fields = (
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: submitted.id, fieldKey: "qaSignature" },
        })
      )
    ).map((error) => error.field)

    expect(fields).toEqual(
      expect.arrayContaining(["inspection", "discrepancy"])
    )

    await save(qa, submitted, {
      inspection: [
        {
          sn: "2.1",
          visualCondition: "Good",
          specMatch: "Yes",
          qaStatus: "PASS",
        },
        {
          sn: "2.2",
          visualCondition: "Damaged Item",
          specMatch: "No",
          qaStatus: "REJECT",
          notes: "Sheet dented along one edge",
        },
      ],
      discrepancy: "Yes",
      vendorNotified: "Yes",
      handover: "Yes",
    })

    const locked = await signField({
      ctx: { database, actor: qa },
      input: { recordId: submitted.id, fieldKey: "qaSignature" },
    })

    expect(locked.state).toBe("locked")
    expect((await shown(locked)).signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const [, followUp] = await deliveries()

    expect(followUp?.state).toBe("draft")
    expect(await shown(followUp!)).toMatchObject({
      items: [{ sn: "2.2", description: SHEET, qtyOrdered: 2 }],
    })

    expect(
      (await listNotifications(database, pm)).map((each) => each.kind)
    ).toContain("lock_announced")

    const titles = sectionsOf(d76, {
      ...locked.payload,
      ...(await shown(locked)),
    }).map((section) => section.title)

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Receiving metadata",
        "3.0 Discrepancy & escalation",
        "4.0 Inventory handover",
      ])
    )
  })

  it("starts no follow-up once every line is passed in full", async () => {
    await signField({
      ctx: { database, actor: po },
      input: { recordId: order, fieldKey: "dispatchSignature" },
    })

    const [delivery] = await deliveries()

    await save(io, delivery!, {
      waybillNumber: "WB-4472",
      items: [
        { sn: "2.1", qtyReceived: 12 },
        { sn: "2.2", qtyReceived: 2 },
      ],
    })

    const submitted = await submitRecord({
      ctx: { database, actor: io },
      input: { recordId: delivery!.id },
    })

    await save(qa, submitted, {
      inspection: ["2.1", "2.2"].map((sn) => ({
        sn,
        visualCondition: "Good",
        specMatch: "Yes",
        qaStatus: "PASS",
      })),
      discrepancy: "No",
      handover: "Yes",
    })

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: submitted.id, fieldKey: "qaSignature" },
    })

    expect(await deliveries()).toHaveLength(1)
  })

  it("is read by the PM, LE, PO and CR, and hidden from everyone else", async () => {
    await signField({
      ctx: { database, actor: po },
      input: { recordId: order, fieldKey: "dispatchSignature" },
    })

    for (const role of ["PM", "LE", "PO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.6", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.6", "write")).toBe(
        false
      )
      expect(
        (await recordListOf(database, reader, projectId, "D7.6")).groups
      ).toHaveLength(1)
    }

    expect(await can(database, io, projectId, "D7.6", "write")).toBe(true)
    expect(await can(database, qa, projectId, "D7.6", "approve")).toBe(true)

    const finance = await addPerson("Finance Efua", ["FO"])

    await expect(
      recordListOf(database, finance, projectId, "D7.6")
    ).rejects.toBeInstanceOf(PermissionDeniedError)
  })
})
