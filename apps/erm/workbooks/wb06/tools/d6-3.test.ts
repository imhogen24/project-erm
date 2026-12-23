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
  presentationNotesStart,
  presentationNotesValues,
} from "@/server/review/presentation-notes"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { closureAssignee, closureTasks } from "@/lib/presentation-notes"

import { d63 } from "./d6-3"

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

const MEETING = {
  proposedDate: "2027-04-20",
  leadPresenter: "Ama Owusu",
  clientAttendees: "Kwaku Ampofo, Efua Mensah",
}

// P6.2 to D6.2 locked, which opens D6.3, unless `withD62` is false.
async function unblocked(withD62 = true) {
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

  if (withD62) {
    await addRecord("D6.2", MEETING)
  }
}

// 4.0's rows, with each task's status.
function closure(...statuses: string[]) {
  return closureTasks.map((task, index) => ({
    task,
    assignee: closureAssignee,
    status: statuses[index] ?? null,
  }))
}

// The start with every required field filled in, and `extra` over it.
async function ready(extra: JsonObject = {}): Promise<JsonObject> {
  return {
    ...(await presentationNotesStart(database, projectId, 1)),
    noteTaker: "Ama Owusu",
    comments: [
      {
        module: "Main Chassis",
        comment: '"Looks too bulky. Can we reduce the footprint?"',
        response:
          "Explained that reducing footprint compromises motor stability. Client understood.",
      },
      {
        module: "User Interface",
        comment: '"We need physical buttons, not just a touch screen."',
      },
    ],
    impression: "Minor Tweaks Needed",
    showstoppers: "No",
    closure: closure("Done", "Done"),
    ...extra,
  }
}

async function draft(values: JsonObject, expectedUpdatedAt?: Date) {
  return saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D6.3",
      cycle: 1,
      values,
      expectedUpdatedAt,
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

describe("D6.3 presentation meeting minutes", () => {
  it("opens in round 1 once D6.2 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.3"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.2", MEETING)

    expect(await open()).toEqual([{ toolId: "D6.3", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.3")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write it; the client, LE, AE, LD, LO and CR read it; nobody approves it", async () => {
    expect(await can(database, pm, projectId, "D6.3", "write")).toBe(true)
    expect(await can(database, pm, projectId, "D6.3", "approve")).toBe(false)

    for (const role of ["Client", "LE", "AE", "LD", "LO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.3", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.3", "write")).toBe(
        false
      )
    }
  })

  it("starts on the same round's D6.2 meeting", async () => {
    expect(await presentationNotesStart(database, projectId, 1)).toEqual({
      actualDate: "2027-04-20",
      leadPresenter: "Ama Owusu",
      clientAttendees: "Kwaku Ampofo, Efua Mensah",
    })

    await addRecord("D6.2", { ...MEETING, proposedDate: "2027-06-01" }, 2)

    expect(
      (await presentationNotesStart(database, projectId, 2)).actualDate
    ).toBe("2027-06-01")
    expect(
      (await presentationNotesStart(database, projectId, 1)).actualDate
    ).toBe("2027-04-20")
  })

  it("refuses Submit while a closing task is Pending, naming it, then locks once signed", async () => {
    const pending = await draft(
      await ready({ closure: closure("Done", "Pending") })
    )

    await signField({
      ctx: { database, actor: pm },
      input: { recordId: pending.id, fieldKey: "pmSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: pending.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "closure",
        message: expect.stringContaining(
          "Mark every closing task Done before signing"
        ),
      }),
    ])

    const { rows } = await database.pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM tool_records WHERE id = $1",
      [pending.id]
    )

    const done = await draft(await ready(), rows[0]!.updated_at)

    await signField({
      ctx: { database, actor: pm },
      input: { recordId: done.id, fieldKey: "pmSignature" },
    })

    const locked = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: done.id },
    })

    expect(locked.state).toBe("locked")
    expect(presentationNotesValues(locked.payload).signedDate).toMatch(
      /^\d{4}-\d{2}-\d{2}$/
    )
  })

  it("never drops a closing task", async () => {
    expect(
      await refusal(
        draft(await ready({ closure: closure("Done").slice(0, 1) }))
      )
    ).toEqual([
      expect.objectContaining({
        field: "closure",
        message: "Must keep its 2 fixed rows",
      }),
    ])
  })

  it("refuses Submit unsigned", async () => {
    const record = await draft(await ready())

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "pmSignature" }),
      ])
    )
  })

  it("prints every section in the PDF", async () => {
    const record = await draft(await ready())

    const titles = sectionsOf(d63, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Meeting execution metadata",
        "2.0 Live feedback capture",
        "3.0 Overall approval sentiment",
        "4.0 Meeting closure & routing",
      ])
    )
  })
})
