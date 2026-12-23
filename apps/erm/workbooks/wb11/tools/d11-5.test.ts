import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { billingCells } from "@/lib/final-billing"
import { billingStart } from "@/server/delivery/final-billing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { toolStatus } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let fo: string

let he: string

let pm: string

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

async function lock(toolId: string, payload: JsonObject = {}) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', $3, now())",
    [projectId, toolId, payload]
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

const today = new Date().toISOString().slice(0, 10)

async function submitted(values: JsonObject = {}) {
  const saved = await saveDraft({
    ctx: { database, actor: fo },
    input: {
      projectId,
      toolId: "D11.5",
      cycle: 1,
      values: {
        ...(await billingStart(database, projectId)),
        contractValue: 260000,
        handoverVerified: "Yes",
        invoiceAuthorized: "Yes",
        paymentTerms: "Net 15 Days",
        phaseClosed: "Yes",
        ...values,
      },
    },
  })

  return submitRecord({
    ctx: { database, actor: fo },
    input: { recordId: saved.id },
  })
}

const told = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (notice) => `${notice.title}: ${notice.text}`
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
  )

  projectId = rows[0]!.id
  fo = await addPerson("Esi Badu", ["FO"])
  he = await addPerson("Kofi Owusu", ["HE"])
  pm = await addPerson("Abena Boateng", ["PM"])

  // The contract worth GHS 250,000.00, and the advance of GHS 100,000.00
  // cleared on D2.14.
  await lock("D2.2", {
    coreVariables: [
      { variable: "Total Contract Value (GHS)", value: "GHS 250,000.00" },
    ],
  })
  await lock("D2.12", { invoiceDate: "2026-11-02" })
  await lock("D2.14", { paymentDate: "2026-11-10" })
  await lock("D3.1", {
    paymentSchedule: [
      { milestone: "Advance Payment", amountDue: 100000 },
      { milestone: "Final Handover", amountDue: 150000 },
    ],
  })

  // D11.4 locked: the machine is handed over, so D11.5 opens.
  for (const toolId of [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D11.1",
    "D11.2",
    "D11.3",
    "D11.4",
  ]) {
    await lock(toolId)
  }
})

afterAll(async () => {
  await database.pool.end()
})

describe("D11.5 Final Billing Authorization", () => {
  it("opens after D11.4 locks, on the PM, today and D3.2's value, with what has been received", async () => {
    expect(await toolStatus(database, projectId, "D11.5")).toMatchObject({
      missing: [],
    })
    expect(await billingStart(database, projectId)).toEqual({
      projectManager: "Abena Boateng",
      noticeDate: today,
      contractValue: 250000,
    })
    expect(
      await systemValuesOf(database, projectId, "D11.5", null)
    ).toMatchObject({
      projectName: "Meat Slicer",
      paymentsReceived: "GHS 100,000.00",
      receivedSoFar: 100000,
    })

    // The balance follows the value as it is typed.
    expect(
      billingCells({ contractValue: 260000, receivedSoFar: 100000 })
    ).toEqual({ outstandingBalance: "GHS 160,000.00" })
    expect(billingCells({ contractValue: 260000 })).toEqual({})
  })

  it("refuses a No in 3.0 or 4.0", async () => {
    expect(
      await refusal(
        submitted({ handoverVerified: "No", invoiceAuthorized: "No" })
      )
    ).toEqual([
      {
        field: "handoverVerified",
        message:
          "Verify the Final Handover Certificate (D11.4), then answer Yes",
      },
      {
        field: "invoiceAuthorized",
        message: "Answer Yes to authorize the final invoice",
      },
    ])
  })

  it("keeps the figures it was submitted with; the HE's signature locks it and tells the FO and the PM", async () => {
    const record = await submitted()

    expect(record.payload).toMatchObject({
      paymentsReceived: "GHS 100,000.00",
      outstandingBalance: "GHS 160,000.00",
    })
    expect(await told(he)).toEqual([
      "D11.5 is waiting for your signature: Head of Operations Signature on Final Billing Authorization, Meat Slicer",
    ])

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: record.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(await told(fo)).toEqual([
      "D11.5 is approved: Final Billing Authorization on Meat Slicer: Raise the final invoice. Outstanding balance: GHS 160,000.00. Payment terms: Net 15 Days",
    ])
    expect(await told(pm)).toEqual([
      "D11.5 is approved: Final Billing Authorization on Meat Slicer: Final billing is authorized.",
    ])
    expect(locked.payload).toMatchObject({
      paymentsReceived: "GHS 100,000.00",
      outstandingBalance: "GHS 160,000.00",
    })
    expect(await systemValuesOf(database, projectId, "D11.5", locked)).toEqual({
      projectName: "Meat Slicer",
      signedDate: today,
    })
  })

  it("can be sent back by the HE", async () => {
    const record = await submitted()

    const back = await sendBackRecord({
      ctx: { database, actor: he },
      input: {
        recordId: record.id,
        reason: "The contract value leaves out the change order",
      },
    })

    expect(back.state).toBe("draft")
    expect(await told(fo)).toEqual([
      "D11.5 was sent back to you: Final Billing Authorization on Meat Slicer: The contract value leaves out the change order",
    ])
  })
})
