import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { jobProcessValues } from "@/server/fabrication/job-process"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can, PermissionDeniedError } from "@imhogen/engine/permissions"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import {
  InvalidTransitionError,
  StaleRecordError,
} from "@imhogen/engine/records/record-errors"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { signRow } from "@imhogen/engine/records/sign-row"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d81 } from "./d8-1"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const SHIFT = "2027-07-05"

const NEXT_SHIFT = "2027-07-06"

const signOff = { field: "tasks", column: "signOff" }

let projectId: string

let ws: string

let le: string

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

async function addLocked(toolId: string, payload: JsonObject, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5)",
    [projectId, toolId, cycle, payload, "2027-07-01T09:00:00Z"]
  )
}

// A shift's briefing, locked once both technicians signed their rows.
async function addBriefing(
  shiftDate: string,
  technicians: string[],
  cycle = 1
) {
  await addLocked("D8.2", { shiftDate }, cycle)
  await addLocked(
    "D8.3",
    {
      shiftDate,
      attendance: technicians.map((technician) => ({ technician })),
    },
    cycle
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
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.1' AND cycle = $2",
    [projectId, cycle]
  )

  return rows[0]!.id
}

const tableRows = z.array(z.record(z.string(), z.json())).catch([])

const rowsOf = (payload: JsonObject) => tableRows.parse(payload.tasks)

// What the form sends: the WS's answers, never the shift's day, the
// project's name, or a signature, their own or a row's.
async function save(values: JsonObject, cycle = 1) {
  const current = await getRecord({
    ctx: { database, actor: ws },
    input: { recordId: await recordId(cycle) },
  })

  const answers = Object.fromEntries(
    Object.entries(current.payload).filter(
      ([key]) =>
        !["shiftDate", "projectName", "wsSignature", "signedDate"].includes(key)
    )
  )

  answers.tasks = rowsOf(current.payload).map((row) =>
    Object.fromEntries(
      Object.entries(row).filter(([column]) => column !== "signOff")
    )
  )

  return saveDraft({
    ctx: { database, actor: ws },
    input: {
      projectId,
      toolId: "D8.1",
      cycle,
      values: { ...answers, ...values },
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

const task = (
  description: string,
  status = "Pending",
  technician = "Joseph Kuffour"
) => ({
  description,
  drawing: "DWG-101-A",
  technician,
  machinery: "Bandsaw",
  hours: 2,
  status,
})

const cut = task("Cut 50x50mm RHS to 2m lengths", "Done")

const tack = task("Tack weld the base frame", "Pending", "Akwasi Frimpong")

const complete: JsonObject = {
  supervisor: "Kwame Boateng",
  target: "Complete main chassis welding",
  tasks: [cut, tack],
  roadblocks: "No",
  verified: "Yes",
}

// The shift's work order started and filled in.
async function drafted(values: JsonObject = {}) {
  await raiseRecord(database, ws, projectId, "D8.1", SHIFT, "Kwame Boateng")

  return save({ ...complete, ...values })
}

// The same, its finished task signed off, signed by the WS and submitted.
async function submitted(values: JsonObject = {}) {
  const draft = await drafted(values)

  await signRow({
    ctx: { database, actor: ws },
    input: { recordId: draft.id, cell: { ...signOff, row: 0 } },
  })
  await signField({
    ctx: { database, actor: ws },
    input: { recordId: draft.id, fieldKey: "wsSignature" },
  })

  return submitRecord({
    ctx: { database, actor: ws },
    input: { recordId: draft.id },
  })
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
  pm = await addPerson("Ama Owusu", ["PM"])
  await addPerson("Joseph Kuffour", ["T"])
  await addPerson("Akwasi Frimpong", ["T"])
  await addLocked("D7.7", {})
  await addBriefing(SHIFT, ["Joseph Kuffour", "Akwasi Frimpong"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("D8.1 Job Process Sheet", () => {
  it("opens once a shift's D8.3 locks, for the days with one", async () => {
    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).toContain("D8.1")

    expect(
      await refusal(raiseRecord(database, ws, projectId, "D8.1", NEXT_SHIFT))
    ).toEqual([
      expect.objectContaining({
        message: "D8.3 has no locked record for 2027-07-06 yet",
      }),
    ])

    await addBriefing(NEXT_SHIFT, ["Joseph Kuffour"], 2)

    expect(await recordListOf(database, ws, projectId, "D8.1")).toMatchObject({
      noun: "Shift",
      listsDays: true,
      raisable: [NEXT_SHIFT, SHIFT],
    })
  })

  it("starts the shift's work order with the WS as supervisor, one per shift", async () => {
    const cycle = await raiseRecord(
      database,
      ws,
      projectId,
      "D8.1",
      SHIFT,
      "Kwame Boateng"
    )

    const record = await getRecord({
      ctx: { database, actor: ws },
      input: { recordId: await recordId(cycle) },
    })

    expect(record.payload).toMatchObject({
      shiftDate: SHIFT,
      supervisor: "Kwame Boateng",
    })
    expect(await jobProcessValues(database, projectId, record.payload)).toEqual(
      { projectName: "Meat Slicer" }
    )
    expect((await recordListOf(database, ws, projectId, "D8.1")).raisable).toBe(
      null
    )
  })

  it("gives tasks only to the technicians briefed on that shift", async () => {
    await addBriefing(NEXT_SHIFT, ["Ama Serwaa"], 2)

    const options = async (shiftDate: string) =>
      (await liveColumnOptionsOf(database, projectId, "D8.1", { shiftDate }))
        .get("tasks")
        ?.get("technician")

    expect(await options(SHIFT)).toEqual(["Joseph Kuffour", "Akwasi Frimpong"])
    expect(await options(NEXT_SHIFT)).toEqual(["Ama Serwaa"])

    const draft = await drafted({
      tasks: [task("Grind the welds", "Pending", "Ama Serwaa")],
    })

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: draft.id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: draft.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "tasks",
        row: 0,
        column: "technician",
        message: "Ama Serwaa is not one of the options",
      }),
    ])
  })

  it("is signed off by the WS on the draft, only on a task marked Done", async () => {
    const draft = await drafted()

    expect(
      (await getRecordScreen(database, ws, projectId, "D8.1", 1)).can.signRows
    ).toEqual([{ ...signOff, row: 0 }])
    expect(
      (await getRecordScreen(database, le, projectId, "D8.1", 1)).can.signRows
    ).toEqual([])

    expect(
      await refusal(
        signRow({
          ctx: { database, actor: ws },
          input: { recordId: draft.id, cell: { ...signOff, row: 1 } },
        })
      )
    ).toEqual([
      expect.objectContaining({
        ...signOff,
        row: 1,
        message: "Signed once Status is Done",
      }),
    ])

    await expect(
      signRow({
        ctx: { database, actor: le },
        input: { recordId: draft.id, cell: { ...signOff, row: 0 } },
      })
    ).rejects.toThrow(
      new PermissionDeniedError("Only WS may sign Supervisor Sign-off, row 2.1")
    )

    const signed = await signRow({
      ctx: { database, actor: ws },
      input: {
        recordId: draft.id,
        cell: {
          ...signOff,
          row: 0,
        },
      },
    })

    expect(signed.state).toBe("draft")
    expect(rowsOf(signed.payload)[0]).toMatchObject({
      signOff: { signedBy: ws },
    })

    await expect(
      signRow({
        ctx: { database, actor: ws },
        input: { recordId: draft.id, cell: { ...signOff, row: 0 } },
      })
    ).rejects.toThrow(
      new InvalidTransitionError(
        "Supervisor Sign-off, row 2.1 is already signed"
      )
    )

    const shown = await getRecordScreen(database, le, projectId, "D8.1", 1)

    expect(rowsOf(shown.record!.shown)[0]).toMatchObject({
      signOff: { signedBy: "Kwame Boateng" },
    })
  })

  it("keeps a task's sign-off while its row is unchanged, wherever it moves", async () => {
    const draft = await drafted()

    await signRow({
      ctx: { database, actor: ws },
      input: { recordId: draft.id, cell: { ...signOff, row: 0 } },
    })
    await signField({
      ctx: { database, actor: ws },
      input: { recordId: draft.id, fieldKey: "wsSignature" },
    })

    const grind = task("Grind the welds")
    const moved = await save({ tasks: [grind, cut, tack] })

    expect(rowsOf(moved.payload).map((row) => "signOff" in row)).toEqual([
      false,
      true,
      false,
    ])
    // The WS's own signature vouches for the whole sheet, so it goes.
    expect(moved.payload.wsSignature).toBeUndefined()

    const edited = await save({ tasks: [grind, { ...cut, hours: 3 }, tack] })

    expect(rowsOf(edited.payload).some((row) => "signOff" in row)).toBe(false)
  })

  it("refuses a sign-off on a draft saved since the screen showed it", async () => {
    const draft = await drafted()
    const shown = draft.updatedAt.toISOString()

    await save({ target: "Weld the main chassis" })

    await expect(
      signRow({
        ctx: { database, actor: ws },
        input: {
          recordId: draft.id,
          cell: { ...signOff, row: 0 },
          updatedAt: shown,
        },
      })
    ).rejects.toBeInstanceOf(StaleRecordError)
  })

  it("needs each Done task signed off, 4.0 at Yes, the details of a breakdown and the WS's signature", async () => {
    const draft = await drafted({ roadblocks: "Yes", verified: "No" })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: draft.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "escalationNotes",
          message: "Give the details of the breakdown or shortage",
        }),
        expect.objectContaining({
          field: "wsSignature",
          message: "Sign the work order before submitting",
        }),
        expect.objectContaining({
          field: "verified",
          message:
            "Answer Yes once the finished tasks are checked against the drawings",
        }),
        expect.objectContaining({
          ...signOff,
          row: 0,
          message: "Must be signed",
        }),
      ])
    )
  })

  it("asks the LE to approve, tells the PM of a breakdown, and tells the WS once approved", async () => {
    const record = await submitted({
      roadblocks: "Yes",
      escalationNotes: "The MIG welder's wire feed jammed",
    })

    expect(record.state).toBe("submitted")
    expect(await kinds(le)).toEqual(["approval_needed"])
    expect(await listNotifications(database, pm, { unreadOnly: true })).toEqual(
      [
        expect.objectContaining({
          kind: "submit_announced",
          title: "D8.1 was submitted",
          text: "Job Process Sheet on Meat Slicer: A machine breakdown or material shortage held up the shift of 5 Jul 2027: The MIG welder's wire feed jammed",
        }),
      ]
    )

    const locked = await approveRecord({
      ctx: { database, actor: le },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
    expect(await kinds(ws)).toEqual(["lock_announced"])
  })

  it("tells the PM nothing when no breakdown held the shift up, and goes back to the WS", async () => {
    const record = await submitted()

    expect(await kinds(pm)).toEqual([])

    const back = await sendBackRecord({
      ctx: { database, actor: le },
      input: {
        recordId: record.id,
        reason: "Task 2.1 still needs its welds ground",
      },
    })

    expect(back.state).toBe("draft")
    expect(await kinds(ws)).toEqual(["sent_back"])
    // The finished task's sign-off stands while its row does.
    expect(rowsOf(back.payload)[0]).toHaveProperty("signOff")
  })

  it("prints each task's sign-off with its time", async () => {
    await submitted()

    const shown = await getRecordScreen(database, le, projectId, "D8.1", 1)
    const payload = shown.record!.shown

    const sections = sectionsOf(d81, {
      ...payload,
      ...(await jobProcessValues(database, projectId, payload)),
    })

    const table = sections.find(
      (section) => section.title === "2.0 Task allocation & routing"
    )

    expect(table?.kind).toBe("table")

    if (table?.kind === "table") {
      expect(table.rows[0]!.at(-1)).toMatch(
        /^Signed by Kwame Boateng on \d{1,2} \w{3} \d{4}, \d{2}:\d{2}$/
      )
      expect(table.rows[1]!.at(-1)).toBe("Not signed")
    }
  })

  it("is written by the WS, approved by the LE, and read by the PM, AE, LD, HE, PO, IO and CR", async () => {
    const readers: Role[] = ["PM", "AE", "LD", "HE", "PO", "IO", "CR"]

    for (const role of readers) {
      const person = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, person, projectId, "D8.1", "read")).toBe(true)
      expect(await can(database, person, projectId, "D8.1", "write")).toBe(
        false
      )
    }

    expect(await can(database, ws, projectId, "D8.1", "write")).toBe(true)
    expect(await can(database, le, projectId, "D8.1", "approve")).toBe(true)

    const technician = await addPerson("Kofi Asante", ["T"])

    expect(await can(database, technician, projectId, "D8.1", "read")).toBe(
      false
    )
  })
})
