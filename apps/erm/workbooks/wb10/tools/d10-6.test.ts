import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { handoverCells } from "@/lib/handover-notice"
import { handoverStart } from "@/server/documentation/handover-notice"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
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

let cr: string

let lo: string

let pm: string

let fo: string

let client: string

async function addProject() {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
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

    if (role !== "Client") {
      await database.pool.query(
        "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
        [rows[0]!.id, role]
      )
    }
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

const closure = (
  statuses = ["Yes", "Yes", "Yes"],
  vault = "Verified"
): JsonObject[] => [
  { task: "Machine delivered", status: statuses[0] },
  {
    task: "TDP sent",
    status: statuses[1],
    reference: "Email of 12 Aug 2027",
  },
  { task: "CAD vaulted", status: statuses[2], reference: vault },
]

async function saveD106(values: JsonObject) {
  const { rows: found } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D10.6'",
    [projectId]
  )

  const existing =
    found[0] &&
    (await getRecord({
      ctx: { database, actor: cr },
      input: { recordId: found[0].id },
    }))

  return saveDraft({
    ctx: { database, actor: cr },
    input: {
      projectId,
      toolId: "D10.6",
      cycle: 1,
      values: {
        projectManager: "Abena Boateng",
        handoverDate: today,
        closure: closure(),
        finalContractValue: 250000,
        warrantyStart: "2027-08-20",
        warrantyEnd: "2028-08-20",
        actionRequired: "Issue the final milestone invoice",
        engineeringClosed: "Yes",
        ...values,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })
}

async function submitD106(values: JsonObject = {}) {
  const saved = await saveD106(values)

  return submitRecord({
    ctx: { database, actor: cr },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  cr = await addPerson("Efua Sarpong", ["CR"])
  lo = await addPerson("Comfort Nyarko", ["LO"])
  pm = await addPerson("Abena Boateng", ["PM"])
  fo = await addPerson("Esi Badu", ["FO"])
  client = await addPerson("Kwaku Ampofo", ["Client"])

  // The contract worth GHS 250,000.00, and the advance of GHS 100,000.00
  // cleared on D2.14.
  await lock("D2.2", {
    coreVariables: [
      { variable: "Total Contract Value (GHS)", value: "GHS 250,000.00" },
    ],
  })
  await lock("D2.12", { invoiceDate: "2027-01-02" })
  await lock("D2.14", { paymentDate: "2027-01-10" })
  await lock("D3.1", {
    paymentSchedule: [
      { milestone: "Advance Payment", amountDue: 100000 },
      { milestone: "Final Handover", amountDue: 150000 },
    ],
  })

  // D10.5 locked: D10.6 opens.
  for (const toolId of [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
    "D10.4",
    "D10.5",
  ]) {
    await lock(toolId)
  }
})

afterAll(async () => {
  await database.pool.end()
})

describe("D10.6 Delivery & Handover Notice", () => {
  it("opens after D10.5 locks, on the PM, the three checks and D3.2's value", async () => {
    expect(await toolStatus(database, projectId, "D10.6")).toMatchObject({
      missing: [],
    })

    const start = await handoverStart(database, projectId)

    expect(start).toMatchObject({
      projectManager: "Abena Boateng",
      finalContractValue: 250000,
    })
    expect(start.closure).toHaveLength(3)
  })

  it("works out the balance from D3.2 as the value is typed", async () => {
    expect(
      await systemValuesOf(database, projectId, "D10.6", null)
    ).toMatchObject({
      receivingDepartment: "Client Relations / Finance",
      clearedSoFar: 100000,
    })
    expect(
      handoverCells({ finalContractValue: 260000, clearedSoFar: 100000 })
    ).toEqual({ outstandingBalance: "GHS 160,000.00" })
    // Submitted, it keeps the balance it was submitted with.
    expect(handoverCells({ finalContractValue: 260000 })).toEqual({})
  })

  it("refuses row 1's Yes before D11.1 locks, a row not Yes, row 3 not Verified, and warranty out of order", async () => {
    expect(
      await refusal(submitD106({ closure: closure(["Yes", "No", "Yes"]) }))
    ).toEqual([{ field: "closure", message: "Every check must be Yes: Row 2" }])
    expect(
      await refusal(submitD106({ closure: closure(undefined, "Not verified") }))
    ).toEqual([
      {
        field: "closure",
        row: 0,
        column: "status",
        message:
          "Yes once the D11.1 Dispatch Schedule & Transport Waybill is locked",
      },
      {
        field: "closure",
        row: 2,
        column: "reference",
        message: "Must be Verified",
      },
    ])
    expect(await refusal(submitD106({ warrantyEnd: "2027-08-01" }))).toEqual([
      {
        field: "warrantyEnd",
        message: "Must be on or after the Warranty Period Start Date",
      },
    ])

    // Row 3 picks only from its own options.
    expect(
      await refusal(submitD106({ closure: closure(undefined, "Sure") }))
    ).toEqual(
      expect.arrayContaining([
        {
          field: "closure",
          row: 2,
          column: "reference",
          message: "Pick one of: Verified, Not verified",
        },
      ])
    )
  })

  it("is signed by the LO, then the PM, which locks it and tells the client and the FO", async () => {
    await lock("D11.1")

    const submitted = await submitD106()

    expect(submitted.payload.outstandingBalance).toBe("GHS 150,000.00")
    expect(
      (await listNotifications(database, lo, { unreadOnly: true })).length
    ).toBeGreaterThan(0)

    await expect(
      signField({
        ctx: { database, actor: pm },
        input: { recordId: submitted.id, fieldKey: "pmSignature" },
      })
    ).rejects.toThrow()

    await signField({
      ctx: { database, actor: lo },
      input: { recordId: submitted.id, fieldKey: "loSignature" },
    })

    expect(
      (await listNotifications(database, pm, { unreadOnly: true })).length
    ).toBeGreaterThan(0)

    const locked = await signField({
      ctx: { database, actor: pm },
      input: { recordId: submitted.id, fieldKey: "pmSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D10.6", locked)
    ).toMatchObject({ signedDate: today })

    const [toFo] = await listNotifications(database, fo, { unreadOnly: true })

    expect(toFo?.text).toBe(
      "Delivery & Handover Notice on Meat Slicer: Final contract value: GHS 250,000.00. Outstanding balance: GHS 150,000.00. Action required: Issue the final milestone invoice"
    )

    const toClient = await listNotifications(database, client, {
      unreadOnly: true,
    })

    expect(toClient.map((notice) => notice.text)).toContain(
      "Delivery & Handover Notice on Meat Slicer: The documentation handover is complete."
    )
  })
})
