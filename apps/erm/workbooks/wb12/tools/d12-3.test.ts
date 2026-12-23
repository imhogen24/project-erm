import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  sendSupportAuditReminders,
  trackerStart,
} from "@/server/support/support-tracker"
import { tools } from "@imhogen/engine/tools/registry"
import { toolStatus } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let pm: string

let qa: string

let le: string

let client: string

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
  }

  return rows[0]!.id
}

async function lock(toolId: string, payload: JsonObject = {}, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, $3, 'locked', $4, now())",
    [projectId, toolId, cycle, payload]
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

const DAY = 86_400_000

const daysAgo = (days: number, from = new Date()) =>
  new Date(from.getTime() - days * DAY).toISOString().slice(0, 10)

const today = daysAgo(0)

const resolved = {
  dateReported: today,
  description: "Conveyor belt slipping under heavy load",
  diagnosis: "Belt tension loosened during break-in",
  resolution: "Walked the operator through the tensioning bolts",
  status: "Resolved",
  dateClosed: today,
}

const typed = {
  clientContact: "Ama Mensah, 0244318075",
  supportLead: "Abena Boateng",
  escalationCheck: "No",
}

// Saved over the tracker as it stands now, as the screen showing it would.
async function saved(values: JsonObject): Promise<ToolRecord> {
  const { rows } = await database.pool.query<{ updated_at: Date }>(
    "SELECT updated_at FROM tool_records WHERE project_id = $1 AND tool_id = 'D12.3'",
    [projectId]
  )

  return saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D12.3",
      cycle: 1,
      expectedUpdatedAt: rows[0]?.updated_at,
      values: { ...typed, windowStart: today, tickets: [], ...values },
    },
  })
}

const told = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (notice) => `${notice.title}: ${notice.text}`
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track, handover_date) VALUES ('Meat Slicer', $1, 'Tier_1', $2) RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`, today]
  )

  projectId = rows[0]!.id
  pm = await addPerson("Abena Boateng", ["PM"])
  qa = await addPerson("Yaw Darko", ["QA"])
  le = await addPerson("Kofi Owusu", ["LE"])
  client = await addPerson("Ama Mensah", ["Client"])

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, submission, received_at, project_id) SELECT request_id, service_track, $2, now(), id FROM projects WHERE id = $1",
    [
      projectId,
      JSON.stringify({
        organization_name: "Accra Meats Ltd",
        contact_person: "Ama Mensah",
        phone_number: "0244318075",
      }),
    ]
  )

  // Workbook 12 is open, and D12.1 locked.
  for (const tool of ["D10.6", "D11.5", "D12.1"]) {
    await lock(tool)
  }
})

afterAll(async () => {
  await database.pool.end()
})

describe("D12.3 Post-Delivery Support Tracker", () => {
  it("opens once the first D12.2 locks, starting on the handover date, the client's contact and the PM", async () => {
    expect((await toolStatus(database, projectId, "D12.3")).missing).toEqual([
      "D12.2 is not locked yet",
    ])

    await lock("D12.2", { operator: "Kojo Mensah" }, 2)

    expect((await toolStatus(database, projectId, "D12.3")).missing).toEqual([])
    expect(await trackerStart(database, projectId)).toEqual({
      windowStart: today,
      clientContact: "Ama Mensah, 0244318075",
      supportLead: "Abena Boateng",
    })

    const draft = await saved({})

    expect(await systemValuesOf(database, projectId, "D12.3", draft)).toEqual({
      windowEnd: new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10),
      finalWeek: "No",
    })
  })

  it("tells the client of each ticket pending, resolved or escalated, and the LE of an escalated one", async () => {
    await lock("D12.2", { operator: "Kojo Mensah" })

    const ticket = {
      dateReported: today,
      description: "VFD throwing Error Code 4",
    }

    await saved({ tickets: [{ ...ticket, status: "Pending" }] })
    await saved({ tickets: [{ ...ticket, status: "Escalated" }] })
    await saved({
      tickets: [
        {
          ...ticket,
          diagnosis: "Grid voltage below 380V",
          resolution: "Advised the client to check the generator",
          status: "Resolved",
          dateClosed: today,
        },
      ],
    })

    expect(await told(client)).toEqual([
      "Support ticket resolved: Post-Delivery Support Tracker on Meat Slicer: Resolved: VFD throwing Error Code 4. What was done: Advised the client to check the generator",
      "Support ticket escalated: Post-Delivery Support Tracker on Meat Slicer: Escalated: VFD throwing Error Code 4",
      "Support ticket pending: Post-Delivery Support Tracker on Meat Slicer: Pending: VFD throwing Error Code 4",
    ])
    expect(await told(le)).toEqual([
      "Support ticket escalated: Post-Delivery Support Tracker on Meat Slicer: Escalated: VFD throwing Error Code 4",
    ])

    // A ticket that moves up when one above it is removed is not told again.
    const belt = {
      dateReported: today,
      description: "Belt slipping under heavy load",
      status: "Pending",
    }

    await saved({ tickets: [resolved, belt] })
    await database.pool.query(
      "UPDATE notifications SET read_at = now() WHERE person_id = $1",
      [client]
    )
    await saved({ tickets: [belt] })

    expect(await told(client)).toEqual([])
  })

  it("closes only in the window's last 7 days, with every ticket resolved and reported within the window", async () => {
    await lock("D12.2", { operator: "Kojo Mensah" })

    // A resolved ticket needs its cause, fix and closing day.
    const bare = await saved({
      tickets: [
        {
          dateReported: today,
          description: "Blade guard rattles",
          status: "Resolved",
        },
      ],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: bare.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ row: 0, column: "diagnosis" }),
      expect.objectContaining({ row: 0, column: "resolution" }),
      expect.objectContaining({ row: 0, column: "dateClosed" }),
    ])

    // Ten days in, the window has three weeks left.
    const early = await saved({
      windowStart: daysAgo(10),
      tickets: [resolved, { ...resolved, status: "Pending" }],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: early.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "tickets",
        message: expect.stringContaining(
          "Resolve every ticket before closing the tracker"
        ),
      }),
      {
        field: "finalWeek",
        message: "The tracker closes in the last 7 days of the support window",
      },
    ])

    // In its last week, a ticket from before the handover is refused.
    const outside = await saved({
      windowStart: daysAgo(25),
      tickets: [resolved, { ...resolved, dateReported: daysAgo(26) }],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: outside.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "tickets",
        row: 1,
        column: "dateReported",
        message: expect.stringContaining("Must be within the support window"),
      }),
    ])

    // A window the client reported nothing in closes too.
    const quiet = await saved({ windowStart: daysAgo(25), tickets: [] })

    expect(
      await submitRecord({
        ctx: { database, actor: pm },
        input: { recordId: quiet.id },
      })
    ).toMatchObject({
      state: "locked",
    })
    await database.pool.query(
      "UPDATE tool_records SET state = 'draft', locked_at = NULL WHERE id = $1",
      [quiet.id]
    )

    const ready = await saved({ windowStart: daysAgo(25), tickets: [resolved] })

    const locked = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: ready.id },
    })

    expect(locked.state).toBe("locked")
    expect(locked.payload).toMatchObject({
      windowEnd: new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10),
      finalWeek: "Yes",
    })
  })

  it("tells the PM and the QA once, in the window's last 7 days, that the final audit is due", async () => {
    await lock("D12.2", { operator: "Kojo Mensah" })
    await saved({ windowStart: daysAgo(20) })

    // Twenty days in, the last week has not come.
    expect(await sendSupportAuditReminders(database)).toBe(0)

    await saved({ windowStart: daysAgo(23) })

    expect(await sendSupportAuditReminders(database)).toBe(2)
    expect(await sendSupportAuditReminders(database)).toBe(0)

    const ends = shownDay(
      new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10)
    )

    for (const person of [pm, qa]) {
      expect(await told(person)).toContain(
        `The final operational audit is due: Post-Delivery Support Tracker on Meat Slicer: the support window ends on ${ends}`
      )
    }

    expect(await told(client)).toEqual([])
  })
})
