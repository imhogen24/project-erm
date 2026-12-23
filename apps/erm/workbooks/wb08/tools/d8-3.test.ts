import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { getDocumentControl } from "@/server/document-control/document-control"
import { safetyBriefingValues } from "@/server/fabrication/safety-briefing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can, PermissionDeniedError } from "@imhogen/engine/permissions"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import {
  InvalidTransitionError,
  RecordNotEditableError,
  StaleRecordError,
} from "@imhogen/engine/records/record-errors"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { signRow } from "@imhogen/engine/records/sign-row"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { withdrawRecord } from "@imhogen/engine/records/withdraw-record"
import { getRecordScreen } from "@/server/records/screen"
import { ValidationError } from "@imhogen/engine/records/validate"
import { signaturesWaitingFor } from "@imhogen/engine/records/waiting-signatures"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { d83 } from "./d8-3"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const SHIFT = "2027-07-05"

const NEXT_SHIFT = "2027-07-06"

const signature = { field: "attendance", column: "technicianSignature" }

let projectId: string

let ws: string

let joseph: string

let akwasi: string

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

async function recordId(cycle = 1) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D8.3' AND cycle = $2",
    [projectId, cycle]
  )

  return rows[0]!.id
}

async function save(values: JsonObject, cycle = 1) {
  const current = await getRecord({
    ctx: { database, actor: ws },
    input: { recordId: await recordId(cycle) },
  })

  // The form sends what the WS answers, never the shift's day or a
  // signature, their own or a technician's.
  const answers = Object.fromEntries(
    Object.entries(current.payload).filter(
      ([key]) => !["shiftDate", "wsSignature", "signedDate"].includes(key)
    )
  )

  const rows = z
    .array(z.record(z.string(), z.json()))
    .catch([])
    .parse(current.payload.attendance)

  answers.attendance = rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).filter(([column]) => column !== "technicianSignature")
    )
  )

  return saveDraft({
    ctx: { database, actor: ws },
    input: {
      projectId,
      toolId: "D8.3",
      cycle,
      values: { ...answers, ...values },
      expectedUpdatedAt: current.updatedAt,
    },
  })
}

const attended = (technician: string, gloves = "Yes") => ({
  technician,
  taskRole: "MIG welder",
  safetyGlasses: "Yes",
  weldingHelmet: "Yes",
  gloves,
  steelToeBoots: "Yes",
})

const complete: JsonObject = {
  supervisor: "Kwame Boateng",
  topic: "Hot work near the cutting table",
  attendance: [attended("Joseph Kuffour"), attended("Akwasi Frimpong")],
  deniedEntry: "No",
}

// A shift's log started, filled in, signed by the WS and submitted.
async function submitted() {
  await raiseRecord(database, ws, projectId, "D8.3", SHIFT, "Kwame Boateng")

  const draft = await save(complete)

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
  joseph = await addPerson("Joseph Kuffour", ["T"])
  akwasi = await addPerson("Akwasi Frimpong", ["T"])
  await addLocked("D7.7", {})
  await addLocked("D8.2", { shiftDate: SHIFT })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D8.3 Safety Briefing & PPE Log", () => {
  it("opens once a shift's D8.2 locks, for the days with one", async () => {
    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).toContain("D8.3")

    await addLocked("D8.2", { shiftDate: NEXT_SHIFT }, 2)

    const list = await recordListOf(database, ws, projectId, "D8.3")

    expect(list).toMatchObject({
      noun: "Shift",
      picksDay: false,
      listsDays: true,
      raisable: [NEXT_SHIFT, SHIFT],
    })

    expect(
      await refusal(raiseRecord(database, ws, projectId, "D8.3", "2027-07-09"))
    ).toEqual([
      expect.objectContaining({
        message: "D8.2 has no locked record for 2027-07-09 yet",
      }),
    ])
  })

  it("starts the shift's log with the WS as supervisor, one log per shift", async () => {
    const cycle = await raiseRecord(
      database,
      ws,
      projectId,
      "D8.3",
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

    // No shift is left to start, so there is no New.
    expect((await recordListOf(database, ws, projectId, "D8.3")).raisable).toBe(
      null
    )
  })

  it("lists each technician once, and needs the WS's signature to submit", async () => {
    await raiseRecord(database, ws, projectId, "D8.3", SHIFT)

    const unsigned = await save(complete)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "wsSignature",
        message: "Sign the log before submitting",
      }),
    ])

    const twice = await save({
      ...complete,
      attendance: [attended("Joseph Kuffour"), attended("Joseph Kuffour")],
    })

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: twice.id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: twice.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "attendance",
          row: 1,
          column: "technician",
        }),
      ])
    )
  })

  it("is signed by each technician on their own row only once submitted", async () => {
    await raiseRecord(database, ws, projectId, "D8.3", SHIFT)

    const draft = await save(complete)

    await expect(
      signRow({
        ctx: { database, actor: joseph },
        input: { recordId: draft.id, cell: { ...signature, row: 0 } },
      })
    ).rejects.toThrow(
      new RecordNotEditableError(
        "Technician Signature, row 2.1 is signed once the record is submitted"
      )
    )

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: draft.id, fieldKey: "wsSignature" },
    })

    const record = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: draft.id },
    })

    expect(record.state).toBe("submitted")
    expect(await kinds(joseph)).toEqual(["signature_needed"])
    expect(await kinds(akwasi)).toEqual(["signature_needed"])

    await expect(
      signRow({
        ctx: { database, actor: ws },
        input: { recordId: record.id, cell: { ...signature, row: 0 } },
      })
    ).rejects.toThrow(
      new PermissionDeniedError(
        "Only Joseph Kuffour may sign Technician Signature, row 2.1"
      )
    )
    await expect(
      signRow({
        ctx: { database, actor: akwasi },
        input: { recordId: record.id, cell: { ...signature, row: 0 } },
      })
    ).rejects.toBeInstanceOf(PermissionDeniedError)

    const signed = await signRow({
      ctx: { database, actor: joseph },
      input: {
        recordId: record.id,
        cell: {
          ...signature,
          row: 0,
        },
      },
    })

    expect(signed.state).toBe("submitted")
    expect(await kinds(joseph)).toEqual([])
    expect(await kinds(akwasi)).toEqual(["signature_needed"])

    await expect(
      signRow({
        ctx: { database, actor: joseph },
        input: { recordId: record.id, cell: { ...signature, row: 0 } },
      })
    ).rejects.toThrow(
      new InvalidTransitionError(
        "Technician Signature, row 2.1 is already signed"
      )
    )
  })

  it("refuses a row signed on a log submitted again since it was opened", async () => {
    const record = await submitted()
    const opened = record.submittedAt!.toISOString()

    await withdrawRecord({
      ctx: { database, actor: ws },
      input: { recordId: record.id },
    })

    const changed = await save({
      attendance: [
        attended("Joseph Kuffour", "No"),
        attended("Akwasi Frimpong"),
      ],
    })

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: changed.id, fieldKey: "wsSignature" },
    })

    const again = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: changed.id },
    })

    await expect(
      signRow({
        ctx: { database, actor: joseph },
        input: {
          recordId: record.id,
          cell: { ...signature, row: 0 },
          submittedAt: opened,
        },
      })
    ).rejects.toBeInstanceOf(StaleRecordError)

    // Another technician's signature in between changes nothing of his.
    await signRow({
      ctx: { database, actor: akwasi },
      input: { recordId: record.id, cell: { ...signature, row: 1 } },
    })

    const signed = await signRow({
      ctx: { database, actor: joseph },
      input: {
        recordId: record.id,
        cell: { ...signature, row: 0 },
        submittedAt: again.submittedAt!.toISOString(),
      },
    })

    expect(signed.state).toBe("locked")
  })

  it("locks when the last technician signs, telling the WS", async () => {
    const record = await submitted()

    await signRow({
      ctx: { database, actor: joseph },
      input: { recordId: record.id, cell: { ...signature, row: 0 } },
    })

    const locked = await signRow({
      ctx: { database, actor: akwasi },
      input: {
        recordId: record.id,
        cell: {
          ...signature,
          row: 1,
        },
      },
    })

    expect(locked.state).toBe("locked")
    expect(await kinds(ws)).toContain("lock_announced")
    expect(await kinds(akwasi)).toEqual([])

    await expect(
      signRow({
        ctx: { database, actor: akwasi },
        input: { recordId: record.id, cell: { ...signature, row: 1 } },
      })
    ).rejects.toBeInstanceOf(RecordNotEditableError)

    const list = await recordListOf(database, ws, projectId, "D8.3")

    expect(list.groups[0]!.records[0]!.state).toBe("locked")
  })

  it("has no approver: Approve is refused and nobody checks it", async () => {
    const record = await submitted()
    const pm = await addPerson("Ama Owusu", ["PM"])

    await expect(
      approveRecord({
        ctx: { database, actor: pm },
        input: { recordId: record.id },
      })
    ).rejects.toThrow(
      new InvalidTransitionError(
        "D8.3 locks once every row of 2.0 Attendance & PPE issuance record is signed"
      )
    )

    for (const person of [ws, joseph, pm]) {
      expect(await can(database, person, projectId, "D8.3", "approve")).toBe(
        false
      )
    }

    expect((await getDocumentControl(database, pm, record.id)).checkedBy).toBe(
      null
    )
  })

  it("offers each technician Sign on their own row, and shows signers by name", async () => {
    const record = await submitted()

    const forJoseph = await getRecordScreen(
      database,
      joseph,
      projectId,
      "D8.3",
      1
    )

    expect(forJoseph.can.signRows).toEqual([{ ...signature, row: 0 }])
    expect(forJoseph.can.approve).toBe(false)
    expect(
      (await getRecordScreen(database, akwasi, projectId, "D8.3", 1)).can
        .signRows
    ).toEqual([{ ...signature, row: 1 }])
    expect(
      (await getRecordScreen(database, ws, projectId, "D8.3", 1)).can.signRows
    ).toEqual([])

    await signRow({
      ctx: { database, actor: joseph },
      input: { recordId: record.id, cell: { ...signature, row: 0 } },
    })

    const shown = await getRecordScreen(database, ws, projectId, "D8.3", 1)

    expect(shown.record?.shown.attendance).toEqual([
      expect.objectContaining({
        technicianSignature: expect.objectContaining({
          signedBy: "Joseph Kuffour",
        }),
      }),
      expect.not.objectContaining({ technicianSignature: expect.anything() }),
    ])
  })

  it("waits on each technician's dashboard until they sign", async () => {
    const record = await submitted()

    expect(
      (await signaturesWaitingFor(database, joseph)).get(projectId)
    ).toEqual(["D8.3"])

    await signRow({
      ctx: { database, actor: joseph },
      input: { recordId: record.id, cell: { ...signature, row: 0 } },
    })

    expect((await signaturesWaitingFor(database, joseph)).get(projectId)).toBe(
      undefined
    )
    expect((await signaturesWaitingFor(database, ws)).get(projectId)).toBe(
      undefined
    )
  })

  it("keeps the rows' signatures when withdrawn, and clears them on an edit", async () => {
    const record = await submitted()

    await signRow({
      ctx: { database, actor: joseph },
      input: { recordId: record.id, cell: { ...signature, row: 0 } },
    })
    await withdrawRecord({
      ctx: { database, actor: ws },
      input: { recordId: record.id },
    })

    const kept = await save({})

    expect(kept.payload.attendance).toEqual([
      expect.objectContaining({ technicianSignature: expect.anything() }),
      expect.not.objectContaining({ technicianSignature: expect.anything() }),
    ])

    const edited = await save({ topic: "Grinding sparks near solvents" })

    expect(edited.payload.attendance).toEqual([
      expect.not.objectContaining({ technicianSignature: expect.anything() }),
      expect.not.objectContaining({ technicianSignature: expect.anything() }),
    ])
  })

  it("prints each row's signer and time, with a gear answered No", async () => {
    const record = await submitted()

    await signRow({
      ctx: { database, actor: joseph },
      input: { recordId: record.id, cell: { ...signature, row: 0 } },
    })

    const shown = await getRecordScreen(database, ws, projectId, "D8.3", 1)
    const payload = shown.record!.shown

    const sections = sectionsOf(d83, {
      ...payload,
      ...safetyBriefingValues(payload),
    })

    expect(sections.map((section) => section.title)).toEqual(
      expect.arrayContaining([
        "1.0 Briefing metadata",
        "2.0 Attendance & PPE issuance record",
        "3.0 Incident & compliance verification",
      ])
    )

    const table = sections.find(
      (section) => section.title === "2.0 Attendance & PPE issuance record"
    )

    expect(table?.kind).toBe("table")

    if (table?.kind === "table") {
      expect(table.rows[0]!.at(-1)).toMatch(
        /^Signed by Joseph Kuffour on \d{1,2} \w{3} \d{4}, \d{2}:\d{2}$/
      )
      expect(table.rows[1]!.at(-1)).toBe("Not signed")
    }
  })

  it("is written by the WS, signed by the T, and read by the PM, LE, IO and CR", async () => {
    expect(await can(database, ws, projectId, "D8.3", "write")).toBe(true)
    expect(await can(database, joseph, projectId, "D8.3", "read")).toBe(true)
    expect(await can(database, joseph, projectId, "D8.3", "write")).toBe(false)

    for (const role of ["PM", "LE", "IO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D8.3", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D8.3", "write")).toBe(
        false
      )
    }

    const finance = await addPerson("Finance Efua", ["FO"])

    expect(await can(database, finance, projectId, "D8.3", "read")).toBe(false)
  })
})

describe("a gear answered No", () => {
  it("is a warning answer of each protective gear column", () => {
    const table = d83.fields.find((field) => field.key === "attendance")

    expect(table?.type).toBe("table")

    if (table?.type === "table") {
      const warned = table.columns.flatMap((column) =>
        column.type === "select" && column.warnsOn ? [column.key] : []
      )

      expect(warned).toEqual([
        "safetyGlasses",
        "weldingHelmet",
        "gloves",
        "steelToeBoots",
      ])
    }
  })
})
