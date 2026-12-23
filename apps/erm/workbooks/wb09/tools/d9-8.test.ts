import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { deliveryStart } from "@/server/quality/delivery"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let qa: string

let pm: string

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

const today = new Date().toISOString().slice(0, 10)

// The QA fills in the notice with the answers given and submits it.
async function submitNotice(answers: {
  attached: string
  crated: string
  closed: string
  targetDate: string
}) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D9.8'",
    [projectId]
  )

  const existing =
    rows[0] &&
    (await getRecord({
      ctx: { database, actor: qa },
      input: { recordId: rows[0].id },
    }))

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.8",
      cycle: 1,
      values: {
        ...(await deliveryStart(database, projectId, "Mavis Hammond")),
        certificateAttached: answers.attached,
        crated: answers.crated,
        targetDate: answers.targetDate,
        location: "Kumasi Meat Market, Stall 14",
        transport: "Requires forklift at destination; Keep dry",
        phaseClosed: answers.closed,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })

  return submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  qa = await addPerson("Mavis Hammond", ["QA"])
  pm = await addPerson("Ama Boateng", ["PM"])

  // Fabrication and testing done: D9.7's certificate locked.
  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2", "D9.3", "D9.4", "D9.7"]) {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', '{}', now())",
      [projectId, tool]
    )
  }
})

afterAll(async () => {
  await database.pool.end()
})

describe("D9.8 Delivery Authorization Notice", () => {
  it("starts on the QA writing it, today and the project's PM", async () => {
    expect(
      await deliveryStart(
        database,
        projectId,
        "Mavis Hammond",
        new Date("2027-07-09T10:00:00Z")
      )
    ).toEqual({
      issuedBy: "Mavis Hammond",
      noticeDate: "2027-07-09",
      receivingPm: "Ama Boateng",
    })
  })

  it("refuses submit while a clearance or the phase closure is No, or the delivery date has gone", async () => {
    expect(
      await refusal(
        submitNotice({
          attached: "No",
          crated: "No",
          closed: "No",
          targetDate: "2020-01-01",
        })
      )
    ).toEqual(
      expect.arrayContaining([
        {
          field: "certificateAttached",
          message: "Attach the D9.7 certificate to the machine first",
        },
        { field: "crated", message: "Crate the machine for transport first" },
        { field: "phaseClosed", message: "Answer Yes once Phase 9 is closed" },
      ])
    )

    expect(
      await refusal(
        submitNotice({
          attached: "Yes",
          crated: "Yes",
          closed: "Yes",
          targetDate: "2020-01-01",
        })
      )
    ).toEqual([
      {
        field: "targetDate",
        message: "The delivery date can't be in the past",
      },
    ])
  })

  it("goes to the PM, whose signature locks it, tells the QA and gives the date", async () => {
    const submitted = await submitNotice({
      attached: "Yes",
      crated: "Yes",
      closed: "Yes",
      targetDate: today,
    })

    expect(submitted.state).toBe("submitted")
    expect(
      (await listNotifications(database, pm, { unreadOnly: true })).map(
        (each) => each.kind
      )
    ).toContain("signature_needed")

    const locked = await signField({
      ctx: { database, actor: pm },
      input: { recordId: submitted.id, fieldKey: "pmSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      (await listNotifications(database, qa, { unreadOnly: true })).map(
        (each) => each.text
      )
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Delivery is authorised"),
      ])
    )
    expect(
      await systemValuesOf(database, projectId, "D9.8", locked)
    ).toMatchObject({ projectName: "Meat Slicer", signedDate: today })
  })
})
