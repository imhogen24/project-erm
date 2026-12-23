import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import {
  asColumnWriter,
  columnsWrittenBy,
} from "@imhogen/engine/records/column-writers"
import { newPicks } from "@imhogen/engine/records/picked"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  revisionTicketsStart,
  revisionTicketsValues,
} from "@/server/review/revision-tickets"
import { defineTool, type ToolInput } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d67 } from "./d6-7"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let pm: string

let ld: string

let engineer: string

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
        email: "kwaku@asantemills.test",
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

// P6.2 to D6.5 locked, and D6.6 too, with the sheet's three changes,
// unless `withD66` is false.
async function unblocked(withD66 = true) {
  for (const toolId of [
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
    "D6.2",
    "D6.3",
    "D6.4",
    "D6.5",
  ]) {
    await addRecord(toolId)
  }

  if (withD66) {
    await addRecord("D6.6", {
      changes: [
        {
          change: "Increase chamber volume",
          effort: 24,
          directive: "Change Order Required",
        },
        {
          change: "Change panel color",
          effort: 0.5,
          directive: "Execute Revision",
        },
        { change: "Add a cup holder", effort: 2, directive: "Reject" },
        {
          change: "Abort mobile application",
          effort: -40,
          directive: "Execute Scope Reduction",
        },
      ],
    })
  }
}

const TICKETS = [
  {
    change: "Change panel color",
    engineer: "Kelvin Boateng",
    cadTool: "AutoCAD",
    task: "Update BOM color spec to Safety Yellow (RAL 1028).",
    hours: 0.5,
    status: "Pending",
  },
  {
    change: "Abort mobile application",
    engineer: "Kelvin Boateng",
    cadTool: "Other",
    task: "Remove the mobile UI tasks from the backlog.",
    hours: 2,
    status: "Pending",
  },
]

const done = TICKETS.map((ticket) => ({ ...ticket, status: "Done" }))

const FILLED = { tickets: done, allDone: "Yes", filesSaved: "Yes" }

async function save(actor: string, values: JsonObject, at?: Date) {
  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D6.7",
      cycle: 1,
      values,
      expectedUpdatedAt: at,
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
  ld = await addPerson("Yaw Darko", ["LD"])
  engineer = await addPerson("Kelvin Boateng", ["AE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.7 engineering revision tickets", () => {
  it("opens in round 1 once D6.6 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.7"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.6")

    expect(await open()).toEqual([{ toolId: "D6.7", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.7")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write it and the LD keep only Status; the LE, AE and CR read it; the client never sees it", async () => {
    expect(await can(database, pm, projectId, "D6.7", "write")).toBe(true)
    expect(await can(database, ld, projectId, "D6.7", "write")).toBe(false)
    expect(await can(database, ld, projectId, "D6.7", "read")).toBe(true)
    expect(columnsWrittenBy("D6.7", ["LD"])?.columns).toEqual(["status"])
    expect(columnsWrittenBy("D6.7", ["PM"])).toBeUndefined()
    expect(columnsWrittenBy("D6.7", ["LE"])).toBeUndefined()

    for (const role of ["LE", "AE", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.7", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.7", "write")).toBe(
        false
      )
    }

    const client = await addPerson("Kwaku Ampofo", ["Client"])

    expect(await can(database, client, projectId, "D6.7", "read")).toBe(false)
  })

  it("starts on one Pending ticket per D6.6 change marked for execution, with its hours", async () => {
    expect(await revisionTicketsStart(database, projectId, 1)).toEqual({
      tickets: [
        { change: "Change panel color", hours: 0.5, status: "Pending" },
        { change: "Abort mobile application", hours: -40, status: "Pending" },
      ],
    })

    expect(await revisionTicketsStart(database, projectId, 2)).toEqual({
      tickets: [],
    })
  })

  it("fills in the PM, the day it was started, the project and client and the total hours", async () => {
    const record = await save(pm, { tickets: TICKETS })

    const values = await revisionTicketsValues(database, projectId, {
      id: record.id,
      state: "draft",
      payload: record.payload,
    })

    expect(values).toEqual({
      issuingPm: "Ama Owusu",
      dateIssued: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      projectClient: "Meat Slicer / Asante Mills",
      totalHours: 2.5,
    })
  })

  it("tells each engineer the PM picks which ticket is theirs, once", async () => {
    const record = await save(pm, { tickets: TICKETS })

    const told = await listNotifications(database, engineer)

    expect(told.map((each) => each.title)).toEqual(
      expect.arrayContaining([
        "Ticket REV-01 on D6.7 Engineering Revision Tickets is yours",
        "Ticket REV-02 on D6.7 Engineering Revision Tickets is yours",
      ])
    )

    await save(pm, { tickets: done }, record.updatedAt)

    expect(await listNotifications(database, engineer)).toHaveLength(
      told.length
    )
    expect(newPicks("D6.7", { tickets: TICKETS }, { tickets: done })).toEqual(
      []
    )
  })

  it("lets the LD change Status and nothing else", async () => {
    const record = await save(pm, { tickets: TICKETS })

    const changed = await save(
      ld,
      {
        tickets: TICKETS.map((ticket) => ({
          ...ticket,
          status: "In Progress",
          hours: 99,
        })),
        allDone: "Yes",
      },
      record.updatedAt
    )

    expect(changed.payload.tickets).toEqual(
      TICKETS.map((ticket) => ({ ...ticket, status: "In Progress" }))
    )
    expect(changed.payload.allDone).toBeUndefined()

    expect(
      await refusal(save(ld, { tickets: TICKETS.slice(1) }, changed.updatedAt))
    ).toEqual([expect.objectContaining({ field: "tickets" })])
  })

  it("does not let the LD start the record", async () => {
    await expect(save(ld, { tickets: TICKETS })).rejects.toThrow(
      "must be started by its writers first"
    )
  })

  it("refuses Submit while a ticket is not Done, naming it", async () => {
    const record = await save(pm, {
      ...FILLED,
      tickets: [TICKETS[0], done[1]],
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
        field: "tickets",
        message: expect.stringContaining("Ticket REV-01"),
      }),
    ])
  })

  it("refuses Submit until both 3.0 answers are Yes, then locks once signed", async () => {
    const record = await save(pm, { ...FILLED, filesSaved: "No" })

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
    ).toEqual([expect.objectContaining({ field: "filesSaved" })])

    const yes = await save(
      pm,
      FILLED,
      (
        await getRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      ).updatedAt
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
      (
        await revisionTicketsValues(database, projectId, {
          id: locked.id,
          state: "locked",
          payload: locked.payload,
        })
      ).signedDate
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("shows the LD the tickets with only Status to change and no rows to add", () => {
    const rule = columnsWrittenBy("D6.7", ["LD"])!
    const shown = asColumnWriter(d67, rule, 2)
    const table = shown.fields.find((field) => field.key === "tickets")

    expect(table?.type === "table" && table.keptRows).toEqual({
      locked: ["ticketId", "change", "engineer", "cadTool", "task", "hours"],
      only: true,
      count: 2,
    })
  })

  it("refuses column writers on a tool that does not name its writers, or on a column it does not have", () => {
    const base: ToolInput = {
      id: "X1",
      name: "Example",
      workbook: "wb06",
      fields: [
        {
          key: "rows",
          label: "Rows",
          type: "table",
          columns: [{ key: "note", label: "Note", type: "text" }],
        },
      ],
    }

    expect(() =>
      defineTool({
        ...base,
        columnWriters: { roles: ["LD"], field: "rows", columns: ["note"] },
      })
    ).toThrow("Column writers need the tool to name its writers")

    expect(() =>
      defineTool({
        ...base,
        writers: ["PM"],
        columnWriters: { roles: ["LD"], field: "rows", columns: ["nope"] },
      })
    ).toThrow("nope is not a column of rows the form writes")
  })

  it("refuses Submit until the PM signs", async () => {
    const record = await save(pm, FILLED)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "pmSignature" })])
  })

  it("prints every section in the PDF", async () => {
    const record = await save(pm, FILLED)

    const titles = sectionsOf(d67, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Ticket metadata",
        "2.0 Revision work orders",
        "3.0 Ticket closure verification",
      ])
    )
  })
})
