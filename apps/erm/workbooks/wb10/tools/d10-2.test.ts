import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { authoringStart } from "@/server/documentation/technical-authoring"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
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

let le: string

let he: string

let ae: string

let cr: string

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

// The starting sections, each with its expert and `status`.
function sections(status: string) {
  const start = authoringStart()

  return Object.fromEntries(
    ["userManual", "maintenanceGuide"].map((key) => [
      key,
      // SAFETY: authoringStart builds both tables as lists of rows.
      (start[key] as JsonObject[]).map((row) => ({
        ...row,
        expert: "Kojo Mensah",
        status,
      })),
    ])
  )
}

async function submitD102(values: JsonObject) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D10.2'",
    [projectId]
  )

  const existing =
    rows[0] &&
    (await getRecord({
      ctx: { database, actor: le },
      input: { recordId: rows[0].id },
    }))

  const saved = await saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "D10.2",
      cycle: 1,
      values: {
        writer: "Kojo Mensah",
        startDate: "2027-07-01",
        targetDate: "2027-07-20",
        complete: "Yes",
        ...sections("Approved"),
        ...values,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })

  return submitRecord({
    ctx: { database, actor: le },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  le = await addPerson("Kojo Mensah", ["LE"])
  he = await addPerson("Yaw Darko", ["HE"])
  ae = await addPerson("Fiifi Acquah", ["AE"])
  cr = await addPerson("Esi Ofori", ["CR"])

  // D10.1 locked: D10.2 opens.
  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8", "D10.1"]) {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', '{}', now())",
      [projectId, tool]
    )
  }
})

afterAll(async () => {
  await database.pool.end()
})

describe("D10.2 Technical Authoring Tracker", () => {
  it("opens after D10.1 locks with the seven sections Pending", async () => {
    expect(await toolStatus(database, projectId, "D10.2")).toMatchObject({
      missing: [],
    })

    const start = authoringStart()

    expect(start.userManual).toHaveLength(4)
    expect(start.maintenanceGuide).toHaveLength(3)
    expect(start.maintenanceGuide).toContainEqual({
      sn: "3.2",
      section: "Lubrication Points & Consumable Specs",
      status: "Pending",
    })
  })

  it("refuses submit while a section isn't Approved, 4.0 is No, or the target is before the start", async () => {
    const drafted = sections("Approved")

    // SAFETY: sections builds both tables as lists of rows.
    const manual = drafted.userManual as JsonObject[]

    const errors = await refusal(
      submitD102({
        userManual: manual.map((row, index) =>
          index === 2 ? { ...row, status: "Drafted" } : row
        ),
        complete: "No",
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "userManual",
          message: expect.stringContaining(
            "Every user manual section must be Approved"
          ),
        }),
        {
          field: "complete",
          message: "Answer Yes once both manuals are complete",
        },
      ])
    )
    expect(errors).not.toContainEqual(
      expect.objectContaining({ field: "maintenanceGuide" })
    )
    expect(await refusal(submitD102({ targetDate: "2027-06-20" }))).toEqual([
      {
        field: "targetDate",
        message: "The target date can't be before the start date",
      },
    ])
  })

  it("goes to the HE, who can send back or sign to lock and tell the AE and CR", async () => {
    const submitted = await submitD102({})

    expect(submitted.state).toBe("submitted")
    expect(
      (await listNotifications(database, he, { unreadOnly: true })).map(
        (each) => each.kind
      )
    ).toContain("signature_needed")

    const sentBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, reason: "Add the guard photos" },
    })

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord({
      ctx: { database, actor: le },
      input: { recordId: sentBack.id },
    })

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: resubmitted.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D10.2", locked)
    ).toMatchObject({ projectName: "Meat Slicer", signedDate: today })

    for (const person of [ae, cr]) {
      expect(
        (await listNotifications(database, person, { unreadOnly: true })).map(
          (each) => each.text
        )
      ).toEqual([
        "Final Technical Data Package Manifest on Meat Slicer can be started",
      ])
    }
  })
})
