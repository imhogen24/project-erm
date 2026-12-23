import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { prepChecks } from "@/lib/qa-checklist"
import { surfaceChecks } from "@/lib/visual-inspection"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { latestRun } from "@imhogen/engine/records/runs"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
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

let le: string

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

// The QA locks D9.1, which opens D9.2 with Run 1.
async function lockChecklist() {
  const draft = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.1",
      cycle: 1,
      values: {
        qaOfficer: "Kojo Asante",
        prepDate: "2027-07-05",
        unitLocation: "Testing Bay 2",
        leadEngineer: "Efua Mensah",
        checks: prepChecks.map((row) => ({ ...row, status: "Pass" })),
        latestRevisions: "Yes",
      },
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: draft.id, fieldKey: "qaSignature" },
  })
  await submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: draft.id },
  })
}

// D9.2's Run 1 locks, every check Pass, which opens D9.3 with Run 1.
async function lockVisualRun() {
  const run = await runOf("D9.2", 1)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.2",
      cycle: 1,
      values: {
        qaOfficer: "Kojo Asante",
        timeStarted: "09:30",
        inspectionDate: "2027-07-06",
        method: "Visual",
        checks: surfaceChecks.map((row) => ({
          ...row,
          result: "Pass",
          severity: "N/A",
        })),
        passedVisual: "Yes",
        ncrIssued: "N/A",
      },
      expectedUpdatedAt: run.updatedAt,
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: saved.id, fieldKey: "qaSignature" },
  })
  await submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

async function runOf(toolId: string, cycle: number) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = $2 AND cycle = $3",
    [projectId, toolId, cycle]
  )

  return getRecord({
    ctx: { database, actor: qa },
    input: { recordId: rows[0]!.id },
  })
}

const line = (status: string, actual: number) => ({
  feature: "Overall Chassis Length",
  nominal: 1500,
  tolerance: "± 2.0",
  actual,
  status,
})

async function submitAudit(values: JsonObject) {
  const run = await runOf("D9.3", 1)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.3",
      cycle: 1,
      values: {
        qaOfficer: "Kojo Asante",
        measurementTools: "Digital Caliper, Height Gauge",
        ...values,
      },
      expectedUpdatedAt: run.updatedAt,
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: saved.id, fieldKey: "qaSignature" },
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
  qa = await addPerson("Kojo Asante", ["QA"])
  le = await addPerson("Efua Mensah", ["LE"])
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D7.7', 1, 'locked', '{}', now()), ($1, 'D8.6', 1, 'locked', '{\"machineLocation\": \"Testing Bay 2\"}', now())",
    [projectId]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D9.3 Dimensional Audit Report", () => {
  it("starts Run 1 once D9.2's first run locks, on the project's QA", async () => {
    await lockChecklist()

    expect(await latestRun(database, projectId, "D9.3")).toBeUndefined()

    await lockVisualRun()

    expect((await runOf("D9.3", 1)).payload).toMatchObject({
      run: 1,
      qaOfficer: "Kojo Asante",
    })
  })

  it("refuses Yes in 3.0 while a line is FAIL", async () => {
    await lockChecklist()
    await lockVisualRun()

    expect(
      await refusal(
        submitAudit({
          dimensions: [line("PASS", 1500.5), line("FAIL", 1503.5)],
          withinTolerance: "Yes",
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "withinTolerance",
        message: "A dimension is FAIL: answer No",
      }),
    ])
  })

  it("works out each variance with its sign, tells the LE, and locks as Failed once the LE approves", async () => {
    await lockChecklist()
    await lockVisualRun()

    const submitted = await submitAudit({
      dimensions: [
        line("PASS", 1500),
        line("FAIL", 1503.5),
        line("PASS", 1499.25),
      ],
      withinTolerance: "No",
    })

    expect(submitted.state).toBe("submitted")
    expect(submitted.payload.dimensions).toEqual([
      expect.objectContaining({ variance: "0" }),
      expect.objectContaining({ variance: "+3.5" }),
      expect.objectContaining({ variance: "-0.75" }),
    ])
    expect(
      (await listNotifications(database, le, { unreadOnly: true })).map(
        (each) => each.title
      )
    ).toEqual(expect.arrayContaining([expect.stringContaining("D9.3")]))

    await expect(
      signField({
        ctx: { database, actor: qa },
        input: { recordId: submitted.id, fieldKey: "leSignature" },
      })
    ).rejects.toThrow("Only LE may sign Lead Engineer Approval")

    const locked = await signField({
      ctx: { database, actor: le },
      input: { recordId: submitted.id, fieldKey: "leSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(await latestRun(database, projectId, "D9.3")).toMatchObject({
      cycle: 1,
      result: "Failed",
    })
  })
})
