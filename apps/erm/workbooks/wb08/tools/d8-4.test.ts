import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { stages } from "@/lib/routing-traveler"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { recordRowPreviews } from "@imhogen/engine/records/record-rows"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { signRow } from "@imhogen/engine/records/sign-row"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { getRecordScreen } from "@imhogen/engine/records/screen"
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

const signOff = { field: "stages", column: "signOff" }

let projectId: string

let ws: string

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

async function addLocked(toolId: string, payload: JsonObject, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, now(), now() + make_interval(secs => $5))",
    [projectId, toolId, cycle, payload, cycle]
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

async function recordId(cycle = 1) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.4' AND cycle = $2",
    [projectId, cycle]
  )

  return rows[0]!.id
}

const tableRows = z.array(z.record(z.string(), z.json())).catch([])

const rowsOf = (payload: JsonObject) => tableRows.parse(payload.stages)

// What the form sends: the WS's answers, never the batch's name, a
// signature, or the day signed.
async function save(
  change: (rows: JsonObject[]) => JsonObject[],
  values: JsonObject = {}
) {
  const current = await getRecord({
    ctx: { database, actor: ws },
    input: { recordId: await recordId() },
  })

  const answers = Object.fromEntries(
    Object.entries(current.payload).filter(
      ([key]) => !["batchName", "wsSignature", "signedDate"].includes(key)
    )
  )

  answers.stages = change(
    rowsOf(current.payload).map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([column]) => column !== "signOff")
      )
    )
  )

  return saveDraft({
    ctx: { database, actor: ws },
    input: {
      projectId,
      toolId: "D8.4",
      cycle: 1,
      values: { ...answers, ...values },
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

// Stages `from` to `to`, counted from 0, given a technician and the day
// they finished.
const done =
  (from: number, to: number) =>
  (rows: JsonObject[]): JsonObject[] =>
    rows.map((row, index) =>
      index >= from && index <= to
        ? { ...row, technician: "Joseph Kuffour", completedOn: "2027-07-05" }
        : row
    )

async function started() {
  await raiseRecord(database, ws, projectId, "D8.4", BATCH, "Kwame Boateng")

  return getRecord({
    ctx: { database, actor: ws },
    input: { recordId: await recordId() },
  })
}

async function signStages(id: string, count: number) {
  for (let row = 0; row < count; row += 1) {
    await signRow({
      ctx: { database, actor: ws },
      input: { recordId: id, cell: { ...signOff, row } },
    })
  }
}

const kinds = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (each) => each.kind
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  ws = await addPerson("Kwame Boateng", ["WS"])
  le = await addPerson("Efua Mensah", ["LE"])
  await addPerson("Joseph Kuffour", ["T"])
  await addLocked("D7.7", {})
})

afterAll(async () => {
  await database.pool.end()
})

describe("D8.4 Fabrication Routing Traveler", () => {
  it("opens with Workbook 8 and starts a batch by its typed name, once", async () => {
    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).toContain("D8.4")

    expect(await recordListOf(database, ws, projectId, "D8.4")).toMatchObject({
      noun: "Batch",
      picksName: true,
      raisable: [],
    })

    const record = await started()

    expect(record.payload).toMatchObject({
      batchName: BATCH,
      issuedBy: "Kwame Boateng",
      stages: stages.map(({ stage, process, tools: used }) => ({
        stage,
        process,
        tools: used,
      })),
    })
    expect(String(record.payload.dateIssued)).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    expect(
      await refusal(
        raiseRecord(database, ws, projectId, "D8.4", " main chassis frame ")
      )
    ).toEqual([
      expect.objectContaining({
        message: "There is already a Batch named main chassis frame",
      }),
    ])
    expect(
      await refusal(raiseRecord(database, ws, projectId, "D8.4", "  "))
    ).toEqual([expect.objectContaining({ message: "Name the new Batch" })])

    const list = await recordListOf(database, ws, projectId, "D8.4")

    expect(list.groups[0]!.records[0]!.values).toEqual([
      { label: "Batch / Assembly Name", value: BATCH },
      { label: "2.0 Routing stages", value: "0 of 6 signed" },
      { label: "Traveler Issued By", value: "Kwame Boateng" },
    ])
  })

  it("signs stages off in order, once each is filled in", async () => {
    const { id } = await started()

    expect(
      await refusal(
        signRow({
          ctx: { database, actor: ws },
          input: { recordId: id, cell: { ...signOff, row: 0 } },
        })
      )
    ).toEqual([
      expect.objectContaining({
        row: 0,
        message:
          "Signed once Process Description, Required Tools / Machinery, Assigned To and Date Completed are filled in",
      }),
    ])

    await save(done(0, 2))

    expect(
      (await getRecordScreen(database, ws, projectId, "D8.4", 1)).can.signRows
    ).toEqual([{ ...signOff, row: 0 }])
    expect(
      await refusal(
        signRow({
          ctx: { database, actor: ws },
          input: { recordId: id, cell: { ...signOff, row: 1 } },
        })
      )
    ).toEqual([
      expect.objectContaining({
        row: 1,
        message: "Sign off Supervisor Sign-off, row 1 first",
      }),
    ])

    await signStages(id, 1)

    expect(
      (await getRecordScreen(database, ws, projectId, "D8.4", 1)).can.signRows
    ).toEqual([{ ...signOff, row: 1 }])
    expect(
      (await recordListOf(database, ws, projectId, "D8.4")).groups[0]!
        .records[0]!.values[1]
    ).toEqual({ label: "2.0 Routing stages", value: "1 of 6 signed" })
  })

  it("keeps a signed stage as it was signed", async () => {
    const { id } = await started()

    await save(done(0, 1))
    await signStages(id, 1)

    const saved = await save((rows) =>
      rows.map((row, index) =>
        index <= 1 ? { ...row, tools: "Plasma cutter" } : row
      )
    )

    const [first, second] = rowsOf(saved.payload)

    expect(first).toMatchObject({
      tools: "Bandsaw / Grinders",
      signOff: { signedBy: ws },
    })
    expect(second).toMatchObject({ tools: "Plasma cutter" })

    // A save that leaves the table out keeps the signed stage too.
    const current = await getRecord({
      ctx: { database, actor: ws },
      input: { recordId: await recordId() },
    })

    const without = await saveDraft({
      ctx: { database, actor: ws },
      input: {
        projectId,
        toolId: "D8.4",
        cycle: 1,
        values: Object.fromEntries(
          Object.entries(current.payload).filter(
            ([key]) =>
              !["stages", "batchName", "wsSignature", "signedDate"].includes(
                key
              )
          )
        ),
        expectedUpdatedAt: current.updatedAt,
      },
    })

    expect(rowsOf(without.payload)[0]).toMatchObject({
      tools: "Bandsaw / Grinders",
      signOff: { signedBy: ws },
    })
  })

  it("holds the coat until a locked D8.5 clears the batch", async () => {
    const { id } = await started()

    await save(done(0, 5), { qcRequired: "Yes", qcAttached: "No" })
    await signStages(id, 5)

    expect(
      (await getRecordScreen(database, ws, projectId, "D8.4", 1)).can.signRows
    ).toEqual([])

    await save((rows) => rows, { qcAttached: "Yes" })

    expect(
      await refusal(
        signRow({
          ctx: { database, actor: ws },
          input: { recordId: id, cell: { ...signOff, row: 5 } },
        })
      )
    ).toEqual([
      expect.objectContaining({
        row: 5,
        message: "No locked D8.5 has cleared this batch yet",
      }),
    ])

    await addLocked("D8.5", { batchName: BATCH, cleared: "No" }, 1)
    await addLocked("D8.5", { batchName: "Hopper Assembly", cleared: "Yes" }, 2)

    expect(
      await refusal(
        signRow({
          ctx: { database, actor: ws },
          input: { recordId: id, cell: { ...signOff, row: 5 } },
        })
      )
    ).toEqual([
      expect.objectContaining({
        message: "No locked D8.5 has cleared this batch yet",
      }),
    ])

    await addLocked("D8.5", { batchName: BATCH, cleared: "Yes" }, 3)

    // 3.0 opens the batch's latest locked D8.5.
    expect(
      await recordRowPreviews(database, projectId, "D8.4", {
        batchName: BATCH,
      })
    ).toEqual([["qcLog", { tool: "D8.5", cycle: 3 }]])

    const signed = await signRow({
      ctx: { database, actor: ws },
      input: { recordId: id, cell: { ...signOff, row: 5 } },
    })

    expect(rowsOf(signed.payload)[5]).toMatchObject({
      signOff: { signedBy: ws },
    })
  })

  it("is never submitted while the latest D8.5 holds the batch", async () => {
    const { id } = await started()

    await save(done(0, 5), { qcRequired: "No", complete: "Yes" })
    await signStages(id, 6)
    await signField({
      ctx: { database, actor: ws },
      input: { recordId: id, fieldKey: "wsSignature" },
    })
    await addLocked("D8.5", { batchName: BATCH, cleared: "No" })

    expect(
      await refusal(
        submitRecord({ ctx: { database, actor: ws }, input: { recordId: id } })
      )
    ).toEqual([
      expect.objectContaining({
        field: "qcRequired",
        message:
          "The latest D8.5 holds this batch: a later inspection must clear it",
      }),
    ])
  })

  it("needs every stage signed, 4.0 Yes and the WS's signature; the LE approves", async () => {
    const { id } = await started()

    await save(done(0, 5), { qcRequired: "No", complete: "Yes" })
    await signStages(id, 4)
    await signField({
      ctx: { database, actor: ws },
      input: { recordId: id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({ ctx: { database, actor: ws }, input: { recordId: id } })
      )
    ).toEqual([
      expect.objectContaining({
        ...signOff,
        row: 4,
        message: "Must be signed",
      }),
      expect.objectContaining({
        ...signOff,
        row: 5,
        message: "Must be signed",
      }),
    ])

    const record = await getRecord({
      ctx: { database, actor: ws },
      input: { recordId: id },
    })

    await signRow({
      ctx: { database, actor: ws },
      input: {
        recordId: id,
        cell: { ...signOff, row: 4 },
        updatedAt: record.updatedAt.toISOString(),
      },
    })
    await signRow({
      ctx: { database, actor: ws },
      input: { recordId: id, cell: { ...signOff, row: 5 } },
    })
    await signField({
      ctx: { database, actor: ws },
      input: { recordId: id, fieldKey: "wsSignature" },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: id },
    })

    expect(submitted.state).toBe("submitted")
    expect(await kinds(le)).toEqual(["approval_needed"])

    // A D8.5 locked since then that holds the batch stops the approval
    // until a later one clears it.
    await addLocked("D8.5", { batchName: BATCH, cleared: "No" }, 1)

    expect(
      await refusal(
        approveRecord({ ctx: { database, actor: le }, input: { recordId: id } })
      )
    ).toEqual([expect.objectContaining({ field: "qcRequired" })])

    await addLocked("D8.5", { batchName: BATCH, cleared: "Yes" }, 2)

    const locked = await approveRecord({
      ctx: { database, actor: le },
      input: { recordId: id },
    })

    expect(locked.state).toBe("locked")
    expect(await kinds(ws)).toContain("lock_announced")
  })

  it("is written by the WS, approved by the LE and read by the rest", async () => {
    const pm = await addPerson("Ama Owusu", ["PM"])
    const qa = await addPerson("Kojo Asante", ["QA"])

    expect(await can(database, ws, projectId, "D8.4", "write")).toBe(true)
    expect(await can(database, le, projectId, "D8.4", "approve")).toBe(true)
    expect(await can(database, pm, projectId, "D8.4", "read")).toBe(true)
    expect(await can(database, pm, projectId, "D8.4", "write")).toBe(false)
    expect(await can(database, qa, projectId, "D8.4", "read")).toBe(false)
  })
})
