import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import { startingCategories } from "@/lib/procurement-list"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import {
  procurementListStart,
  procurementListValues,
} from "@/server/procurement/procurement-list"
import { getRecord } from "@imhogen/engine/records/get-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d72 } from "./d7-2"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let po: string

let fo: string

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

// A Tier 1 project at D7.2: D1.14's Total Project Value of GHS 45,000 is
// D4.8's budget, and D7.1 is locked.
async function atProcurement(track = "Tier_1") {
  projectId = await addProject(track)

  if (track === "Tier_1") {
    await addRecord("D1.14", { totalProjectValue: 45000 })
    await addRecord("D4.8")
    await addRecord("D6.11")
  } else {
    await addRecord("T3.D4.8a")
  }

  po = await addPerson(`Kofi ${track}`, ["PO"])
  fo = await addPerson(`Akosua ${track}`, ["FO"])
}

const budgets = (amounts: number[]): JsonObject => ({
  categories: startingCategories.map((category, index) => ({
    category,
    items: 5,
    budget: amounts[index]!,
  })),
})

// What the screen sends: the PO's answers, or the FO's on the submitted
// record, each saved over the record as last read.
async function save(actor: string, values: JsonObject, on?: ToolRecord) {
  const record =
    on &&
    (await getRecord({ ctx: { database, actor }, input: { recordId: on.id } }))

  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D7.2",
      cycle: 1,
      values,
      expectedUpdatedAt: record?.updatedAt,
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

async function shown(record: ToolRecord) {
  return procurementListValues(
    database,
    projectId,
    { id: record.id, state: record.state, payload: record.payload },
    undefined
  )
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await atProcurement()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D7.2 procurement list and budget allocation", () => {
  it("opens once D7.1 locks, on the sheet's four categories", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).map((each) => each.toolId)

    expect(await open()).not.toContain("D7.2")

    await addRecord("D7.1")

    expect(await open()).toContain("D7.2")
    expect(procurementListStart()).toEqual({
      categories: [
        { category: "Raw Materials (Steel, Plastics)" },
        { category: "COTS - Electronics & Sensors" },
        { category: "COTS - Motors & Mechanical" },
        { category: "Fasteners & Consumables" },
      ],
    })
  })

  it("lets the PO write it and the FO approve it; the PM, LE, AE and CR read it", async () => {
    expect(await can(database, po, projectId, "D7.2", "write")).toBe(true)
    expect(await can(database, fo, projectId, "D7.2", "approve")).toBe(true)

    for (const role of ["PM", "LE", "AE", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D7.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D7.2", "write")).toBe(
        false
      )
    }

    const client = await addPerson("Client Ama", ["Client"])

    expect(await can(database, client, projectId, "D7.2", "read")).toBe(false)
  })

  it("refuses a category named twice", async () => {
    await addRecord("D7.1")

    const record = await save(po, {
      categories: [
        { category: "Fasteners", items: 2, budget: 100 },
        { category: " fasteners", items: 3, budget: 200 },
      ],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: po },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "categories", column: "category" }),
      expect.objectContaining({ field: "categories", column: "category" }),
    ])
  })

  it("within budget, shows D4.8's budget and no overrun, and the FO signs with Yes", async () => {
    await addRecord("D7.1")

    const record = await save(po, budgets([12000, 8500, 20000, 4500]))

    const submitted = await submitRecord({
      ctx: { database, actor: po },
      input: { recordId: record.id },
    })

    expect(
      (await listNotifications(database, fo)).map((each) => each.kind)
    ).toContain("signature_needed")
    expect(await shown(submitted)).toMatchObject({
      procurementOfficer: "Kofi Tier_1",
      allocatedBudget: "GHS 45,000.00",
      overrun: "",
      overBudget: "No",
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: fo },
          input: { recordId: submitted.id, fieldKey: "foSignature" },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "budgetAligned" }),
      ])
    )

    await save(fo, { budgetAligned: "No" }, submitted)

    expect(
      await refusal(
        signField({
          ctx: { database, actor: fo },
          input: { recordId: submitted.id, fieldKey: "foSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "budgetAligned",
        message: "Answer Yes once the plan fits the budget and timeline",
      }),
    ])

    await save(fo, { budgetAligned: "Yes" }, submitted)

    const locked = await signField({
      ctx: { database, actor: fo },
      input: { recordId: submitted.id, fieldKey: "foSignature" },
    })

    expect(locked.state).toBe("locked")
    expect((await shown(locked)).signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("over budget, shows the overrun and needs the FO's reason before signing", async () => {
    await addRecord("D7.1")

    const record = await save(po, budgets([12000, 8500, 25000, 4500]))

    const submitted = await submitRecord({
      ctx: { database, actor: po },
      input: { recordId: record.id },
    })

    expect(submitted.payload).toMatchObject({ overBudget: "Yes" })
    expect(await shown(submitted)).toMatchObject({
      overrun: "GHS 5,000.00",
      overBudget: "Yes",
    })

    await save(fo, { budgetAligned: "Yes" }, submitted)

    expect(
      await refusal(
        signField({
          ctx: { database, actor: fo },
          input: { recordId: submitted.id, fieldKey: "foSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "overrunReason",
        message: "Give the reason for going over budget before signing",
      }),
    ])

    await save(
      fo,
      {
        budgetAligned: "Yes",
        overrunReason: "Imported motors rose 25%; cleared from contingency.",
      },
      submitted
    )

    expect(
      (
        await signField({
          ctx: { database, actor: fo },
          input: { recordId: submitted.id, fieldKey: "foSignature" },
        })
      ).state
    ).toBe("locked")
  })

  it("on Tier 3, has the PO type the budget", async () => {
    await atProcurement("Tier_3")
    await addRecord("D7.1")

    const record = await save(po, budgets([100, 100, 100, 100]))

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: po },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "typedBudget",
        message: "Type the Total Allocated BOM Budget before submitting",
      }),
    ])

    const typed = await save(
      po,
      { ...budgets([100, 100, 100, 150]), typedBudget: 400 },
      record
    )

    const submitted = await submitRecord({
      ctx: { database, actor: po },
      input: { recordId: typed.id },
    })

    expect(await shown(submitted)).toMatchObject({
      overrun: "GHS 50.00",
      overBudget: "Yes",
    })
    expect(await shown(submitted)).not.toHaveProperty("allocatedBudget")
  })

  it("prints the metadata, both tables, the budget check and the clearance", () => {
    expect(
      sectionsOf(d72, budgets([1, 2, 3, 4])).map((section) => section.title)
    ).toEqual(
      expect.arrayContaining([
        "1.0 Procurement metadata",
        "2.0 Categorized procurement & budget check",
        "Budget check",
        "3.0 Long-lead item identification",
        "4.0 Budget clearance",
      ])
    )
  })
})
