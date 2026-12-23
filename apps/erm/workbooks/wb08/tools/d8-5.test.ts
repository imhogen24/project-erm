import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { startingPoints } from "@/lib/in-process-qc"
import { batchResult } from "@/server/fabrication/batch-qc"
import { inProcessQcValues } from "@/server/fabrication/in-process-qc"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { getRecord } from "@imhogen/engine/records/get-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const BATCH = "Main Chassis Frame"

let projectId: string

let ws: string

let qa: string

let le: string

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
    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function addRecord(
  toolId: string,
  state: string,
  payload: JsonObject,
  cycle = 1
) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload) VALUES ($1, $2, $3, $4, $5)",
    [projectId, toolId, cycle, state, payload]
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

const tableRows = z.array(z.record(z.string(), z.json())).catch([])

const pointsOf = (payload: JsonObject) => tableRows.parse(payload.points)

// What the form sends: never the batch, the result, a signature or the day
// signed.
async function save(actor: string, record: ToolRecord, values: JsonObject) {
  const current = await getRecord({
    ctx: { database, actor },
    input: { recordId: record.id },
  })

  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D8.5",
      cycle: current.cycle,
      values: Object.fromEntries(
        Object.entries(values).filter(
          ([key]) =>
            !["batchName", "result", "qaSignature", "signedDate"].includes(key)
        )
      ),
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

const kinds = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (each) => each.kind
  )

// What the WS fills in: the QA Officer named, and each starting point
// given a tolerance.
const request: JsonObject = {
  qaOfficer: "Kojo Asante",
  inspectionDate: "2027-06-24",
  points: startingPoints.map((parameter, index) => ({
    parameter,
    tolerance: `Spec ${index + 1}`,
  })),
}

// The QA's rows, one per starting point, each with its SN, what they
// measured, its status and, on a point not PASS, a note.
const measured = (statuses: string[], notes = "Ground and re-welded") =>
  statuses.map((status, index) => {
    const row: JsonObject = {
      sn: `2.${index + 1}`,
      measured: `Value ${index + 1}`,
      status,
    }

    if (status !== "PASS") {
      row.notes = notes
    }

    return row
  })

const resultsOf = (payload: JsonObject) => tableRows.parse(payload.results)

async function submitted(cycle = 1) {
  await raiseRecord(database, ws, projectId, "D8.5", BATCH)

  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.5' AND cycle = $2",
    [projectId, cycle]
  )

  const draft = await getRecord({
    ctx: { database, actor: ws },
    input: { recordId: rows[0]!.id },
  })

  await save(ws, draft, request)

  return submitRecord({
    ctx: { database, actor: ws },
    input: { recordId: draft.id },
  })
}

// The QA's answers on the submitted record: their 2.0 rows, 3.0 and 4.0.
async function review(
  record: ToolRecord,
  statuses: string[],
  values: JsonObject
) {
  const current = await getRecord({
    ctx: { database, actor: qa },
    input: { recordId: record.id },
  })

  return save(qa, current, {
    ...current.payload,
    results: measured(statuses),
    ...values,
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  ws = await addPerson("Kwame Boateng", ["WS"])
  qa = await addPerson("Kojo Asante", ["QA"])
  le = await addPerson("Efua Mensah", ["LE"])
  await addRecord("D7.7", "locked", {})
  await addRecord("D8.4", "draft", { batchName: BATCH })
  await addRecord("D8.4", "draft", { batchName: "Hopper Assembly" }, 2)
})

afterAll(async () => {
  await database.pool.end()
})

describe("D8.5 In-Process QC Log", () => {
  it("opens with Workbook 8 and starts inspections of D8.4's batches, any number each", async () => {
    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).toContain("D8.5")
    expect(
      (await recordListOf(database, ws, projectId, "D8.5")).raisable
    ).toEqual([BATCH, "Hopper Assembly"])

    expect(
      await refusal(raiseRecord(database, ws, projectId, "D8.5", "Gearbox"))
    ).toEqual([
      expect.objectContaining({
        message: "Choose one of the D8.4 records for the new Inspection",
      }),
    ])

    await raiseRecord(database, ws, projectId, "D8.5", BATCH)
    await raiseRecord(database, ws, projectId, "D8.5", BATCH)

    const { rows } = await database.pool.query<{ payload: JsonObject }>(
      "SELECT payload FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.5' ORDER BY cycle",
      [projectId]
    )

    expect(rows).toHaveLength(2)
    expect(rows[0]!.payload).toMatchObject({
      batchName: BATCH,
      inspectionDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      points: startingPoints.map((parameter) => ({ parameter })),
    })
  })

  it("keeps the QA's table from the WS, who submits without it, and asks the QA to sign", async () => {
    await raiseRecord(database, ws, projectId, "D8.5", BATCH)

    const { rows } = await database.pool.query<{ id: string }>(
      "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.5'",
      [projectId]
    )

    const draft = await getRecord({
      ctx: { database, actor: ws },
      input: { recordId: rows[0]!.id },
    })

    const saved = await save(ws, draft, {
      ...request,
      results: measured(["PASS", "PASS", "PASS", "PASS"]),
    })

    expect(saved.payload.results).toBeUndefined()

    const sent = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: draft.id },
    })

    expect(sent.state).toBe("submitted")
    expect(await kinds(qa)).toEqual(["signature_needed"])
  })

  it("lets the QA write only their table, row for row with the WS's", async () => {
    const record = await submitted()

    const reviewed = await review(record, ["PASS", "PASS", "PASS", "PASS"], {
      points: [{ parameter: "Anything", tolerance: "Anything" }],
    })

    expect(pointsOf(reviewed.payload)).toHaveLength(4)
    expect(pointsOf(reviewed.payload)[0]).toEqual({
      parameter: "Overall Frame Length",
      tolerance: "Spec 1",
    })
    expect(
      tableRows.parse(inProcessQcValues(reviewed.payload).results)[0]
    ).toEqual({
      sn: "2.1",
      parameter: "Overall Frame Length",
      measured: "Value 1",
      status: "PASS",
    })
  })

  it("is signed only with every point measured, and a note on each not PASS", async () => {
    const record = await submitted()

    await review(record, ["PASS", "PASS", "PASS", "PASS"], {
      rework: "No",
      cleared: "Yes",
    })

    const current = await getRecord({
      ctx: { database, actor: qa },
      input: { recordId: record.id },
    })

    await save(qa, current, {
      ...current.payload,
      results: resultsOf(current.payload).map((row, index) =>
        index === 2 ? { ...row, status: "REWORK", notes: "" } : row
      ),
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: record.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "results", row: 2, column: "notes" }),
      ])
    )
  })

  it("never clears a batch with a FAIL, nor a REWORK without its corrective action", async () => {
    const record = await submitted()

    await review(record, ["PASS", "FAIL", "PASS", "PASS"], {
      rework: "No",
      cleared: "Yes",
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: record.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "cleared",
        message: "A point marked FAIL holds the batch: answer No",
      }),
    ])

    await review(record, ["PASS", "PASS", "REWORK", "PASS"], {
      rework: "No",
      cleared: "Yes",
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: record.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "cleared",
        message:
          "A point marked REWORK clears only with the rework and its corrective action in 3.0",
      }),
    ])

    await review(record, ["PASS", "PASS", "REWORK", "PASS"], {
      rework: "Yes",
      correctiveAction: "Ground out the undercut and re-welded joint A4",
      cleared: "Yes",
    })

    const locked = await signField({
      ctx: { database, actor: qa },
      input: { recordId: record.id, fieldKey: "qaSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(locked.payload.result).toBe("Cleared")
    expect(inProcessQcValues(locked.payload).signedDate).toMatch(
      /^\d{4}-\d{2}-\d{2}$/
    )
    expect(await batchResult(database, projectId, BATCH)).toBe("cleared")
    expect(await kinds(ws)).toContain("lock_announced")
    expect(await kinds(le)).not.toContain("lock_announced")

    const list = await recordListOf(database, ws, projectId, "D8.5")

    expect(list.groups[0]!.records[0]!.values).toEqual([
      { label: "Batch", value: BATCH },
      { label: "Inspection Date", value: "24 Jun 2027" },
      { label: "Result", value: "Cleared" },
    ])
  })

  it("holds the batch on No, and tells the WS and the LE", async () => {
    const record = await submitted()

    await review(record, ["PASS", "FAIL", "PASS", "PASS"], {
      rework: "No",
      cleared: "No",
    })

    const locked = await signField({
      ctx: { database, actor: qa },
      input: { recordId: record.id, fieldKey: "qaSignature" },
    })

    expect(locked.payload.result).toBe("Held")
    expect(await batchResult(database, projectId, BATCH)).toBe("held")
    expect(await kinds(ws)).toContain("lock_announced")
    expect(await kinds(le)).toContain("lock_announced")
  })

  it("is written by the WS, approved by the QA and read by the PM, LE, IO and CR", async () => {
    const pm = await addPerson("Ama Owusu", ["PM"])
    const ae = await addPerson("Yaw Darko", ["AE"])

    expect(await can(database, ws, projectId, "D8.5", "write")).toBe(true)
    expect(await can(database, qa, projectId, "D8.5", "approve")).toBe(true)
    expect(await can(database, pm, projectId, "D8.5", "read")).toBe(true)
    expect(await can(database, le, projectId, "D8.5", "write")).toBe(false)
    expect(await can(database, ae, projectId, "D8.5", "read")).toBe(false)
  })
})
