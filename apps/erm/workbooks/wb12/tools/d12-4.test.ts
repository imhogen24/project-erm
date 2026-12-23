import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { auditStart } from "@/server/support/final-operational-audit"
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

let qa: string

let le: string

let he: string

let fo: string

let client: string

async function addProject(track: "Tier_1" | "Tier_3" = "Tier_1") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Pepper Mill', $1, $2) RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`, track]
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

const today = new Date().toISOString().slice(0, 10)

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  qa = await addPerson("Ama QA", ["QA"])
  le = await addPerson("Kojo LE", ["LE"])
  he = await addPerson("Yaw HE", ["HE"])
  fo = await addPerson("Akua FO", ["FO"])
  client = await addPerson("Client Rep", ["Client"])

  const { rows: pRows } = await database.pool.query<{
    request_id: string
    service_track: string
  }>("SELECT request_id, service_track FROM projects WHERE id = $1", [
    projectId,
  ])

  await database.pool.query(
    "INSERT INTO intake_submissions (project_id, request_id, service_track, submission) VALUES ($1, $2, $3, $4)",
    [
      projectId,
      pRows[0]!.request_id,
      pRows[0]!.service_track,
      JSON.stringify({ contact_person: "Naana Client" }),
    ]
  )

  await lock("D10.6", {})
  await lock("D11.5", {})
  await lock("D12.1", {})
  await lock("D12.2", {})
  await lock("D12.3", { windowStart: "2027-01-01" })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D12.4 Final Operational Audit Report", () => {
  it("opens only when D12.3 is locked", async () => {
    const other = await addProject()
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D10.6', 1, 'locked', '{}', now()), ($1, 'D11.5', 1, 'locked', '{}', now()), ($1, 'D12.1', 1, 'locked', '{}', now()), ($1, 'D12.2', 1, 'locked', '{}', now())",
      [other]
    )

    expect((await toolStatus(database, other, "D12.4")).missing).toContain(
      "D12.3 is not locked yet"
    )

    expect(await toolStatus(database, projectId, "D12.4")).toMatchObject({
      missing: [],
    })
  })

  it("starts on Tier 1 with P1.6 specs and client representative", async () => {
    await lock("P1.6", {
      specifications: [
        { statement: "Throughput", target: "500", unit: "kg/h" },
        { statement: "Power draw", target: "3", unit: "kW" },
      ],
    })

    const start = await auditStart(database, projectId, "Ama QA")

    expect(start).toMatchObject({
      auditingEngineer: "Ama QA",
      clientRepresentative: "Naana Client",
    })
    expect(start.performance).toEqual([
      { specification: "Throughput: 500 kg/h" },
      { specification: "Power draw: 3 kW" },
    ])
  })

  it("starts on Tier 3 with three empty spec rows", async () => {
    const t3 = await addProject("Tier_3")
    const start = await auditStart(database, t3, "Ama QA")

    expect(start.performance).toEqual([
      { specification: "" },
      { specification: "" },
      { specification: "" },
    ])
  })

  it("refuses submit when a failed row has no notes", async () => {
    const saved = await saveDraft({
      ctx: { database, actor: qa },
      input: {
        projectId,
        toolId: "D12.4",
        cycle: 1,
        values: {
          auditingEngineer: "Ama QA",
          auditDate: today,
          auditFormat: "On-Site",
          clientRepresentative: "Naana Client",
          performance: [
            {
              specification: "Throughput: 500 kg/h",
              actualPerformance: "480 kg/h",
              status: "Fail",
              notes: "",
            },
          ],
          wearInspection: [
            {
              area: "Operator Comfort / Usability",
              observation: "OK",
              actionRequired: "None",
            },
            {
              area: "Visible Wear & Tear (30 Days)",
              observation: "Minor",
              actionRequired: "None",
            },
            {
              area: "Maintenance Compliance",
              observation: "Good",
              actionRequired: "None",
            },
          ],
          performingOptimally: "No",
        },
      },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: qa },
          input: { recordId: saved.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "performance",
          column: "notes",
          message: "Give notes for a failed check",
        }),
      ])
    )
  })

  it("submits then LE signs then HE locks", async () => {
    const saved = await saveDraft({
      ctx: { database, actor: qa },
      input: {
        projectId,
        toolId: "D12.4",
        cycle: 1,
        values: {
          auditingEngineer: "Ama QA",
          auditDate: today,
          auditFormat: "On-Site",
          clientRepresentative: "Naana Client",
          performance: [
            {
              specification: "Throughput: 500 kg/h",
              actualPerformance: "515 kg/h",
              status: "Pass",
              notes: "",
            },
          ],
          wearInspection: [
            {
              area: "Operator Comfort / Usability",
              observation: "OK",
              actionRequired: "None",
            },
            {
              area: "Visible Wear & Tear (30 Days)",
              observation: "Minor wear",
              actionRequired: "None",
            },
            {
              area: "Maintenance Compliance",
              observation: "Following schedule",
              actionRequired: "None",
            },
          ],
          performingOptimally: "Yes",
        },
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: qa },
      input: { recordId: saved.id },
    })

    expect(submitted.state).toBe("submitted")

    expect(
      (await listNotifications(database, le, { unreadOnly: true })).map(
        (n) => n.kind
      )
    ).toContain("signature_needed")

    const leSigned = await signField({
      ctx: { database, actor: le },
      input: { recordId: submitted.id, fieldKey: "leSignature" },
    })

    expect(leSigned.state).toBe("submitted")

    expect(
      (await listNotifications(database, he, { unreadOnly: true })).map(
        (n) => n.kind
      )
    ).toContain("signature_needed")

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: leSigned.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")

    expect(
      await systemValuesOf(database, projectId, "D12.4", locked)
    ).toMatchObject({
      projectName: "Pepper Mill",
    })

    const foNotices = await listNotifications(database, fo, {
      unreadOnly: true,
    })

    expect(foNotices.some((n) => JSON.stringify(n).includes("D12.5"))).toBe(
      true
    )

    const clientNotices = await listNotifications(database, client, {
      unreadOnly: true,
    })

    expect(
      clientNotices.some(
        (n) =>
          JSON.stringify(n).includes("D12.4") ||
          JSON.stringify(n).includes("audit")
      )
    ).toBe(true)
  })
})
