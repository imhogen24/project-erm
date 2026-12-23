import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { startingChecks } from "@/lib/tooling-checklist"
import { toolingChecklistValues } from "@/server/fabrication/tooling-checklist"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { raisedOptions, raisedValues } from "@imhogen/engine/records/raised"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d82 } from "./d8-2"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

// A later shift tool that waits for each shift's locked D8.2, as D8.3 does.
const briefing = defineTool({
  id: "T8.BRIEFING",
  name: "Shift briefing",
  workbook: "wb08",
  manyRecords: {
    noun: "Shift",
    field: "shiftDate",
    picked: "date",
    listed: ["shiftDate"],
    needsLocked: "D8.2",
  },
  fields: [
    { key: "shiftDate", label: "Shift", type: "date", systemFilled: true },
  ],
})

if (!tools.getTool(briefing.id)) {
  tools.registerTool(briefing)
}

const SHIFT = "2027-07-05"

const NEXT_SHIFT = "2027-07-06"

let projectId: string

let ws: string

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

async function addLocked(toolId: string, payload: JsonObject, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5)",
    [projectId, toolId, cycle, payload, "2027-07-01T09:00:00Z"]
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

async function save(cycle: number, values: JsonObject) {
  const [row] = (
    await database.pool.query<{ id: string }>(
      "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.2' AND cycle = $2",
      [projectId, cycle]
    )
  ).rows

  const current = await getRecord({
    ctx: { database, actor: ws },
    input: { recordId: row!.id },
  })

  // The form sends what the WS answers, never the shift's day.
  const answers = Object.fromEntries(
    Object.entries(current.payload).filter(([key]) => key !== "shiftDate")
  )

  return saveDraft({
    ctx: { database, actor: ws },
    input: {
      projectId,
      toolId: "D8.2",
      cycle,
      values: { ...answers, ...values },
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

const answered = (status: string, correctiveAction = "") =>
  startingChecks.map((each, index) => ({
    ...each,
    status: index === 0 ? status : "Pass",
    correctiveAction: index === 0 ? correctiveAction : "",
  }))

const complete: JsonObject = {
  supervisor: "Kwame Boateng",
  cellArea: "Heavy Welding Bay 1",
  checks: answered("Pass"),
  authorized: "Yes",
}

const open = async () =>
  (await availableTools(database, projectId)).map((each) => each.toolId)

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  ws = await addPerson("Kwame Boateng", ["WS"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("D8.2 Tooling & Setup Checklist", () => {
  it("opens Workbook 8 once D7.7 locks", async () => {
    expect(await open()).not.toContain("D8.2")
    await expect(
      raiseRecord(database, ws, projectId, "D8.2", SHIFT)
    ).rejects.toBeInstanceOf(ToolNotAvailableError)

    await addLocked("D7.7", {})

    expect(await open()).toContain("D8.2")
  })

  it("starts a shift on its day, the sheet's five checks and the WS as supervisor", async () => {
    await addLocked("D7.7", {})

    const cycle = await raiseRecord(
      database,
      ws,
      projectId,
      "D8.2",
      SHIFT,
      "Kwame Boateng"
    )

    const { rows } = await database.pool.query<{ payload: JsonObject }>(
      "SELECT payload FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.2' AND cycle = $2",
      [projectId, cycle]
    )

    expect(rows[0]!.payload).toMatchObject({
      shiftDate: SHIFT,
      supervisor: "Kwame Boateng",
      checks: startingChecks,
    })
  })

  it("takes one shift per day, and only a real day", async () => {
    await addLocked("D7.7", {})
    await raiseRecord(database, ws, projectId, "D8.2", SHIFT)

    expect(
      await refusal(raiseRecord(database, ws, projectId, "D8.2", SHIFT))
    ).toEqual([
      expect.objectContaining({
        field: "shiftDate",
        message: `There is already a Shift for ${SHIFT}`,
      }),
    ])
    expect(
      await refusal(raiseRecord(database, ws, projectId, "D8.2", "2027-02-31"))
    ).toEqual([expect.objectContaining({ field: "shiftDate" })])

    expect(await raiseRecord(database, ws, projectId, "D8.2", NEXT_SHIFT)).toBe(
      2
    )
  })

  it("lists the shifts newest first in one list, with New picking any day", async () => {
    await addLocked("D7.7", {})
    await raiseRecord(database, ws, projectId, "D8.2", SHIFT)
    await raiseRecord(database, ws, projectId, "D8.2", NEXT_SHIFT)

    const list = await recordListOf(database, ws, projectId, "D8.2")

    expect(list).toMatchObject({ noun: "Shift", picksDay: true, raisable: [] })
    expect(list.groups).toHaveLength(1)
    expect(list.groups[0]!.raisedFor).toBe("")
    expect(
      list.groups[0]!.records.map((record) => record.values[0]!.value)
    ).toEqual(["6 Jul 2027", "5 Jul 2027"])
  })

  it("keeps the shift's day when the WS saves", async () => {
    await addLocked("D7.7", {})
    await raiseRecord(database, ws, projectId, "D8.2", SHIFT)

    const saved = await save(1, complete)

    expect(saved.payload.shiftDate).toBe(SHIFT)
    expect(await refusal(save(1, { shiftDate: NEXT_SHIFT }))).toEqual([
      expect.objectContaining({ field: "shiftDate" }),
    ])
  })

  it("refuses Submit unsigned, with a Fail given no corrective action or a No to 3.0", async () => {
    await addLocked("D7.7", {})
    await raiseRecord(database, ws, projectId, "D8.2", SHIFT)

    const unsigned = await save(1, complete)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "wsSignature" })])

    const failed = await save(1, { ...complete, checks: answered("Fail") })

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: failed.id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: failed.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "checks",
        row: 0,
        column: "correctiveAction",
      }),
    ])

    await raiseRecord(database, ws, projectId, "D8.2", NEXT_SHIFT)

    const unauthorized = await save(2, { ...complete, authorized: "No" })

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: unauthorized.id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: unauthorized.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "authorized" })])
  })

  it("locks on the WS's signed submit, with the day signed and who checked each row", async () => {
    await addLocked("D7.7", {})
    await raiseRecord(database, ws, projectId, "D8.2", SHIFT)

    const record = await save(1, {
      ...complete,
      checks: answered("Fail", "Replaced the gas cylinder"),
    })

    expect(record.payload.checks).toEqual(
      startingChecks.map(() => expect.objectContaining({ checkedBy: "KB" }))
    )

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: record.id, fieldKey: "wsSignature" },
    })

    const locked = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")

    const values = toolingChecklistValues(locked.payload)

    expect(values.signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const list = await recordListOf(database, ws, projectId, "D8.2")

    expect(list.groups[0]!.records[0]!.state).toBe("locked")

    expect(
      sectionsOf(d82, { ...locked.payload, ...values }).map(
        (section) => section.title
      )
    ).toEqual(
      expect.arrayContaining([
        "1.0 Setup metadata",
        "2.0 Machinery & tooling verification",
        "3.0 Setup authorization",
      ])
    )
  })

  it("is read by the PM, LE, IO and CR, and hidden from everyone else", async () => {
    for (const role of ["PM", "LE", "IO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D8.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D8.2", "write")).toBe(
        false
      )
    }

    expect(await can(database, ws, projectId, "D8.2", "write")).toBe(true)

    const finance = await addPerson("Finance Efua", ["FO"])

    expect(await can(database, finance, projectId, "D8.2", "read")).toBe(false)
  })
})

describe("a later shift tool that needs the shift's locked D8.2", () => {
  it("offers only the days with a locked D8.2 and no record of its own", async () => {
    await addLocked("D8.2", { shiftDate: SHIFT }, 1)
    await addLocked("D8.2", { shiftDate: NEXT_SHIFT }, 2)
    await addLocked("T8.BRIEFING", { shiftDate: SHIFT })

    expect(await raisedOptions(database, projectId, briefing.id)).toEqual([
      NEXT_SHIFT,
    ])
    expect(
      await raisedValues(database, projectId, briefing.id, NEXT_SHIFT)
    ).toEqual({ shiftDate: NEXT_SHIFT })
    expect(
      await refusal(
        raisedValues(database, projectId, briefing.id, "2027-07-09")
      )
    ).toEqual([
      expect.objectContaining({
        message: "D8.2 has no locked record for 2027-07-09 yet",
      }),
    ])
  })
})
