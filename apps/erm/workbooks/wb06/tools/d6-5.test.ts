import { afterAll, beforeEach, describe, expect, it } from "vitest"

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
  revisionLogStart,
  revisionLogValues,
} from "@/server/review/revision-log"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d65 } from "./d6-5"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const CLIENT_EMAIL = "kwaku@asantemills.test"

let projectId: string

let pm: string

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

// P6.2 to D6.3 locked with two comments, and D6.4 too, with one request,
// unless `withD64` is false.
async function unblocked(withD64 = true) {
  for (const toolId of [
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
    "D6.2",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D6.3", {
    comments: [
      {
        module: "Control Panel",
        comment: "Change control panel color to safety yellow",
      },
      { module: "Main Chassis", comment: "  " },
    ],
  })

  if (withD64) {
    await addRecord("D6.4", {
      requests: [
        {
          module: "Heating Chamber",
          change: "Increase heating chamber volume by 15%",
          reason: "Throughput",
          priority: "High",
        },
      ],
    })
  }
}

const SCOPE_ROW = {
  source: "Scope Revision Sheet",
  change: "Abort the mobile application part of the project brief",
  status: "Aborted",
  notes:
    "Will remove all mobile UI/UX and API tasks from the engineering backlog.",
}

async function draft(values: JsonObject, expectedUpdatedAt?: Date) {
  return saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D6.5",
      cycle: 1,
      values,
      expectedUpdatedAt,
    },
  })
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

  projectId = await addProject()
  pm = await addPerson("Ama Owusu", ["PM"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.5 master revision log", () => {
  it("opens in round 1 once D6.4 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.5"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.4")

    expect(await open()).toEqual([{ toolId: "D6.5", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.5")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write it; the LE, AE, LD and CR read it; the client never sees it", async () => {
    expect(await can(database, pm, projectId, "D6.5", "write")).toBe(true)
    expect(await can(database, pm, projectId, "D6.5", "approve")).toBe(false)

    for (const role of ["LE", "AE", "LD", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.5", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.5", "write")).toBe(
        false
      )
    }

    const client = await addPerson("Kwaku Ampofo", ["Client"])

    expect(await can(database, client, projectId, "D6.5", "read")).toBe(false)
  })

  it("starts on the round's D6.3 comments, then its D6.4 requests, each Pending", async () => {
    expect(await revisionLogStart(database, projectId, 1)).toEqual({
      revisions: [
        {
          source: "D6.3 Meeting",
          change: "Change control panel color to safety yellow",
          status: "Pending",
        },
        {
          source: "D6.4 Form",
          change: "Increase heating chamber volume by 15%",
          status: "Pending",
        },
      ],
    })

    expect(await revisionLogStart(database, projectId, 2)).toEqual({
      revisions: [],
    })
  })

  it("counts the revisions and those still Pending", async () => {
    // Before the first save, the starting rows are counted.
    expect(await revisionLogValues(database, projectId, {}, 1)).toMatchObject({
      totalRevisions: 2,
      openRevisions: 2,
    })

    const start = await revisionLogStart(database, projectId, 1)

    const record = await draft({
      ...start,
      // SAFETY: the start is an array of rows.
      revisions: [...(start.revisions as JsonObject[]), SCOPE_ROW],
    })

    expect(
      await revisionLogValues(database, projectId, record.payload)
    ).toMatchObject({
      projectManager: "Ama Owusu",
      projectClient: "Meat Slicer / Asante Mills",
      totalRevisions: 3,
      openRevisions: 2,
    })
  })

  it("refuses Submit while the 3.0 answer is No, then locks once Yes and signed", async () => {
    const start = await revisionLogStart(database, projectId, 1)
    const record = await draft({ ...start, allTransferred: "No" })

    await signField({
      ctx: { database, actor: pm },
      input: { recordId: record.id, fieldKey: "pmSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "allTransferred",
        message: "Answer Yes once every D6.4 request is in the log",
      }),
    ])

    const yes = await draft(
      { ...start, allTransferred: "Yes" },
      await updatedAt(record.id)
    )

    await signField({
      ctx: { database, actor: pm },
      input: { recordId: yes.id, fieldKey: "pmSignature" },
    })

    const locked = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: yes.id },
    })

    expect(locked.state).toBe("locked")
    expect(
      (await revisionLogValues(database, projectId, locked.payload)).signedDate
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("refuses Submit while a row has no status, naming its SN", async () => {
    const record = await draft({
      revisions: [{ source: SCOPE_ROW.source, change: SCOPE_ROW.change }],
      allTransferred: "Yes",
    })

    await signField({
      ctx: { database, actor: pm },
      input: { recordId: record.id, fieldKey: "pmSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "revisions",
        column: "status",
        message: "Revision 2.1: Required",
      }),
    ])
  })

  it("prints every section in the PDF", async () => {
    const record = await draft(await revisionLogStart(database, projectId, 1))

    const titles = sectionsOf(d65, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Tracking metadata",
        "2.0 Revision tracker",
        "3.0 Log verification",
      ])
    )
  })
})
