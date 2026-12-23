import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  clientFeedbackStart,
  clientFeedbackValues,
} from "@/server/review/client-feedback"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { closureAssignee, closureTasks } from "@/lib/presentation-notes"

import { d64 } from "./d6-4"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const CLIENT_EMAIL = "kwaku@asantemills.test"

let projectId: string

let pm: string

let client: string

let transport: FakeTransport

async function addProject(track = "Tier_1") {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
  )

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, project_id, submission) VALUES ($1, $2, $3, $4)",
    [
      requestId,
      track,
      rows[0]!.id,
      {
        organization_name: "Asante Mills",
        contact_person: "Kwaku Ampofo",
        email: CLIENT_EMAIL,
      },
    ]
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

async function addRecord(toolId: string, payload: JsonObject = {}, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5)",
    [projectId, toolId, cycle, payload, "2027-01-06T09:00:00Z"]
  )
}

const MEETING = {
  proposedDate: "2027-04-20",
  leadPresenter: "Ama Owusu",
  clientAttendees: "Kwaku Ampofo, Efua Mensah",
}

// P6.2 to D6.2 locked, and D6.3 too unless `withD63` is false.
async function unblocked(withD63 = true) {
  for (const toolId of [
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D6.2", MEETING)

  if (withD63) {
    await addRecord("D6.3")
  }
}

const REQUEST = {
  module: "Heating Chamber",
  change: "Increase chamber volume by 15%",
  reason: "Need higher throughput per batch",
  priority: "High",
}

async function draft(values: JsonObject, expectedUpdatedAt?: Date) {
  return saveDraft({
    ctx: { database, actor: client },
    input: {
      projectId,
      toolId: "D6.4",
      cycle: 1,
      values,
      expectedUpdatedAt,
    },
  })
}

async function ready(extra: JsonObject = {}): Promise<JsonObject> {
  return {
    ...(await clientFeedbackStart(database, projectId)),
    requests: [REQUEST],
    ...extra,
  }
}

async function updatedAt(recordId: string) {
  const { rows } = await database.pool.query<{ updated_at: Date }>(
    "SELECT updated_at FROM tool_records WHERE id = $1",
    [recordId]
  )

  return rows[0]!.updated_at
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

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  vi.stubEnv("EMAIL_FROM", "IMHOGEN <noreply@admin.imhogen.com>")
  vi.stubEnv("BETTER_AUTH_URL", "https://erm.imhogen.test")

  transport = createFakeTransport()
  projectId = await addProject()
  pm = await addPerson("Ama Owusu", ["PM"])
  client = await addPerson("Kwaku Ampofo", ["Client"])
  await unblocked()
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await database.pool.end()
})

describe("D6.4 client feedback form", () => {
  it("opens in round 1 once D6.3 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.4"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.3")

    expect(await open()).toEqual([{ toolId: "D6.4", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.4")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("tells the client in the app and by email when D6.3 locks", async () => {
    projectId = await addProject()
    pm = await addPerson("Yaw Pm", ["PM"])
    client = await addPerson("Efua Client", ["Client"])
    await unblocked(false)

    const minutes = await saveDraft({
      ctx: { database, actor: pm },
      input: {
        projectId,
        toolId: "D6.3",
        cycle: 1,
        values: {
          actualDate: MEETING.proposedDate,
          leadPresenter: MEETING.leadPresenter,
          clientAttendees: MEETING.clientAttendees,
          noteTaker: "Yaw Pm",
          comments: [{ module: "Main Chassis", comment: "Too bulky" }],
          impression: "Minor Tweaks Needed",
          showstoppers: "No",
          closure: closureTasks.map((task) => ({
            task,
            assignee: closureAssignee,
            status: "Done",
          })),
        },
      },
    })

    await signField({
      ctx: { database, actor: pm },
      input: { recordId: minutes.id, fieldKey: "pmSignature" },
    })
    await submitRecord({
      ctx: { database, actor: pm, transport },
      input: { recordId: minutes.id },
    })

    expect(
      (await listNotifications(database, client)).filter(
        (each) => each.kind === "tool_open"
      )
    ).toMatchObject([{ title: "D6.4 is waiting for you" }])
    expect(transport.sent.map((email) => email.to)).toEqual([
      "efua.client@imhogen.test",
    ])
    expect(transport.sent[0]!.subject).toMatch(/Client Feedback Form/)
  })

  it("lets the client write it; the PM, LE, LO and CR read it; nobody approves it", async () => {
    expect(await can(database, client, projectId, "D6.4", "write")).toBe(true)
    expect(await can(database, client, projectId, "D6.4", "approve")).toBe(
      false
    )

    expect(await can(database, pm, projectId, "D6.4", "read")).toBe(true)
    expect(await can(database, pm, projectId, "D6.4", "write")).toBe(false)

    for (const role of ["LE", "LO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.4", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.4", "write")).toBe(
        false
      )
    }
  })

  it("fills in the project, client, PM and when the form went out", async () => {
    expect(await clientFeedbackStart(database, projectId)).toEqual({
      signatory: "Kwaku Ampofo",
    })

    expect(
      await clientFeedbackValues(database, projectId, 1, {})
    ).toMatchObject({
      projectName: "Meat Slicer",
      projectManager: "Ama Owusu",
      dispatchedDate: "2027-01-06",
    })
  })

  it("refuses Submit while a request has no Priority, naming its SN", async () => {
    const record = await draft(
      await ready({
        requests: [
          {
            module: REQUEST.module,
            change: REQUEST.change,
            reason: REQUEST.reason,
          },
        ],
      })
    )

    await signField({
      ctx: { database, actor: client },
      input: { recordId: record.id, fieldKey: "clientSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: client },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "requests",
        row: 0,
        column: "priority",
        message: "Request 2.1: Required",
      }),
    ])
  })

  it("saves, then signs and locks, setting the returned date and telling the PM", async () => {
    const saved = await draft(await ready())

    const again = await draft(
      await ready({ requests: [REQUEST, { ...REQUEST, priority: "Low" }] }),
      await updatedAt(saved.id)
    )

    await signField({
      ctx: { database, actor: client },
      input: { recordId: again.id, fieldKey: "clientSignature" },
    })

    const locked = await submitRecord({
      ctx: { database, actor: client, transport },
      input: { recordId: again.id },
    })

    expect(locked.state).toBe("locked")

    const values = await clientFeedbackValues(
      database,
      projectId,
      1,
      locked.payload
    )

    // Kept as signed: a new PM later changes nothing on the locked form.
    expect(locked.payload.projectManager).toBe("Ama Owusu")
    await database.pool.query(
      "UPDATE people SET name = 'Someone Else' WHERE id = $1",
      [pm]
    )
    expect(
      (await clientFeedbackValues(database, projectId, 1, locked.payload))
        .projectManager
    ).toBe("Ama Owusu")

    expect(values.returnedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(values.signedDate).toBe(values.returnedDate)
    expect(
      (await listNotifications(database, pm)).filter(
        (each) => each.kind === "lock_announced"
      )
    ).toMatchObject([
      {
        text: "Client Feedback Form on Meat Slicer: the client signed their revision requests",
      },
    ])
    expect(transport.sent.map((email) => email.to)).toEqual([
      "ama.owusu@imhogen.test",
    ])
  })

  it("refuses Submit unsigned", async () => {
    const record = await draft(await ready())

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: client },
          input: { recordId: record.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "clientSignature" })])
  })

  it("can be signed with no requests", async () => {
    const record = await draft(await ready({ requests: [] }))

    await signField({
      ctx: { database, actor: client },
      input: { recordId: record.id, fieldKey: "clientSignature" },
    })

    expect(
      (
        await submitRecord({
          ctx: { database, actor: client },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("locked")
  })

  it("prints every section in the PDF", async () => {
    const record = await draft(await ready())

    const titles = sectionsOf(d64, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Project & client metadata",
        "2.0 Formal revision requests",
        "3.0 Client authorization",
      ])
    )
  })
})
