import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  scopeAssessmentStart,
  scopeAssessmentValues,
} from "@/server/review/scope-assessment"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d66 } from "./d6-6"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let pm: string

let le: string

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

// P6.2 to D6.4 locked, and D6.5 too, with four changes, one Rejected,
// unless `withD65` is false.
async function unblocked(withD65 = true) {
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
  ]) {
    await addRecord(toolId)
  }

  if (withD65) {
    await addRecord("D6.5", {
      revisions: [
        { change: "Increase chamber volume by 15%", status: "Pending" },
        { change: "Add a cup holder", status: "Rejected" },
        { change: "Change panel color to yellow", status: "Approved" },
        { change: "Abort mobile application", status: "Aborted" },
      ],
    })
  }
}

const SAMPLE_ROWS = [
  {
    change: "Increase chamber volume by 15%",
    inScope: "No",
    effort: 24,
    costImpact: 4500,
    directive: "Change Order Required",
  },
  {
    change: "Change panel color to yellow",
    inScope: "Yes",
    effort: 0.5,
    costImpact: 0,
    directive: "Execute Revision",
  },
  {
    change: "Abort mobile application",
    inScope: "N/A (Scope Reduction)",
    effort: -40,
    costImpact: 0,
    directive: "Execute Scope Reduction",
  },
]

const FILLED = {
  changes: SAMPLE_ROWS,
  changeOrderNeeded: "Yes",
  pastTimeline: "No",
  readyForTickets: "Yes",
}

async function draft(values: JsonObject) {
  return saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D6.6",
      cycle: 1,
      values,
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
  le = await addPerson("Kofi Mensah", ["LE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.6 scope assessment report", () => {
  it("opens in round 1 once D6.5 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.6"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.5")

    expect(await open()).toEqual([{ toolId: "D6.6", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.6")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write it and the LE approve it; the AE, LD and CR read it; the client never sees it", async () => {
    expect(await can(database, pm, projectId, "D6.6", "write")).toBe(true)
    expect(await can(database, pm, projectId, "D6.6", "approve")).toBe(false)
    expect(await can(database, le, projectId, "D6.6", "approve")).toBe(true)
    expect(await can(database, le, projectId, "D6.6", "write")).toBe(false)

    for (const role of ["AE", "LD", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.6", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.6", "write")).toBe(
        false
      )
    }

    const client = await addPerson("Kwaku Ampofo", ["Client"])

    expect(await can(database, client, projectId, "D6.6", "read")).toBe(false)
  })

  it("starts on the round's D6.5 changes that are not Rejected, in order", async () => {
    expect(await scopeAssessmentStart(database, projectId, 1)).toEqual({
      changes: [
        { change: "Increase chamber volume by 15%" },
        { change: "Change panel color to yellow" },
        { change: "Abort mobile application" },
      ],
    })

    expect(await scopeAssessmentStart(database, projectId, 2)).toEqual({
      changes: [],
    })
  })

  it("fills in the PM, the project and the totals of hours and cost impact", async () => {
    const record = await draft(FILLED)

    expect(
      await scopeAssessmentValues(database, projectId, record.payload)
    ).toEqual({
      assessingPm: "Ama Owusu",
      projectName: "Meat Slicer",
      totalEffort: -15.5,
      totalCostImpact: 4500,
    })
  })

  it("refuses Submit while a Change Order row has the Change Order answer No", async () => {
    const record = await draft({ ...FILLED, changeOrderNeeded: "No" })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "changes",
        row: 0,
        message:
          "Increase chamber volume by 15%: A Change Order Required change needs Yes to the Change Order question in 3.0",
      }),
    ])
  })

  it("lets No through when no row needs a Change Order", async () => {
    const record = await draft({
      ...FILLED,
      changes: SAMPLE_ROWS.slice(1),
      changeOrderNeeded: "No",
    })

    expect(
      (
        await submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("submitted")
  })

  it("refuses Submit until the 4.0 answer is Yes", async () => {
    const record = await draft({ ...FILLED, readyForTickets: "No" })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "readyForTickets" })])
  })

  it("tells the LE on submit, then locks as the LE signs, filling in the Date", async () => {
    const transport = createFakeTransport()
    const record = await draft(FILLED)

    expect(
      (
        await submitRecord({
          ctx: { database, actor: pm, transport },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("submitted")
    expect(await listNotifications(database, le)).not.toEqual([])

    await signField({
      ctx: { database, actor: le, transport },
      input: { recordId: record.id, fieldKey: "leSignature" },
    })

    const locked = await getRecord({
      ctx: { database, actor: le },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
    expect(
      (await scopeAssessmentValues(database, projectId, locked.payload))
        .signedDate
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("goes back to the PM when the LE sends it back", async () => {
    const record = await draft(FILLED)

    await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })
    await sendBackRecord({
      ctx: { database, actor: le },
      input: { recordId: record.id, reason: "Recheck the hours" },
    })

    expect(
      (
        await getRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("draft")
  })

  it("prints every section in the PDF", async () => {
    const record = await draft(FILLED)

    const titles = sectionsOf(d66, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Assessment metadata",
        "2.0 Scope alignment & impact analysis",
        "3.0 Financial & schedule escalation",
        "4.0 Approval routing",
      ])
    )
  })
})
