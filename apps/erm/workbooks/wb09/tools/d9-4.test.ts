import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { prepChecks } from "@/lib/qa-checklist"
import { surfaceChecks } from "@/lib/visual-inspection"
import { sourceName } from "@/server/pdf/preview-source"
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

// D9.3's Run 1, every line PASS, approved by the LE, which opens D9.4.
async function lockAuditRun() {
  const submitted = await submitAudit({
    dimensions: [line("PASS", 1500.5)],
    withinTolerance: "Yes",
  })

  await signField({
    ctx: { database, actor: le },
    input: { recordId: submitted.id, fieldKey: "leSignature" },
  })
}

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

const functional = (status: string) => ({
  mechanism: "Heating Chamber Door",
  expected: "Smooth opening; Latch engages securely",
  observation: status === "FAIL" ? "Hinge stiffness detected" : "As expected",
  status,
  ...(status === "FAIL" && { notes: "Hinge binds at 80 degrees" }),
})

const loaded = (status: string, actualDeflection: number) => ({
  component: "Main Base Frame",
  appliedLoad: "500 kg static load",
  maxDeflection: 0.5,
  actualDeflection,
  status,
})

async function submitTest(values: JsonObject) {
  const run = await runOf("D9.4", 1)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.4",
      cycle: 1,
      values: {
        testEngineer: "Kojo Asante",
        testDate: "2027-07-08",
        environment: "Test Bay 1",
        ...values,
      },
      expectedUpdatedAt: run.updatedAt,
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: saved.id, fieldKey: "testSignature" },
  })

  return submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

describe("D9.4 Load & Function Test Report", () => {
  it("starts Run 1 once D9.3's first run locks, on the project's QA and today", async () => {
    await lockChecklist()
    await lockVisualRun()

    expect(await latestRun(database, projectId, "D9.4")).toBeUndefined()

    await lockAuditRun()

    expect((await runOf("D9.4", 1)).payload).toMatchObject({
      run: 1,
      testEngineer: "Kojo Asante",
      testDate: new Date().toISOString().slice(0, 10),
    })
  })

  it("previews P1.6 on Tier 1 and the Drafting SOW & Quote on Tier 3", () => {
    const source = { tool: "P1.6", tier3: "T3.D1.15a" }

    expect(sourceName(source, "Tier_1")).toBe(
      "P1.6 Master Design Specification"
    )
    expect(sourceName(source, "Tier_3")).toMatch(/^T3\.D1\.15a /)
  })

  it("needs a line in each table, refuses a PASS that bent too far, and keeps 4.0 in step", async () => {
    await lockChecklist()
    await lockVisualRun()
    await lockAuditRun()

    expect(
      await refusal(
        submitTest({
          functionalTests: [functional("PASS")],
          loadTests: [],
          passedAll: "Yes",
          ncrTagged: "N/A",
        })
      )
    ).toEqual([expect.objectContaining({ field: "loadTests" })])

    expect(
      await refusal(
        submitTest({
          functionalTests: [functional("PASS")],
          loadTests: [loaded("PASS", 0.2), loaded("PASS", 0.7)],
          passedAll: "Yes",
          ncrTagged: "N/A",
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "loadTests",
        row: 1,
        column: "status",
        message: "It bent more than the maximum allowed: mark it FAIL",
      }),
    ])

    expect(
      await refusal(
        submitTest({
          functionalTests: [functional("FAIL")],
          loadTests: [loaded("PASS", 0.2)],
          passedAll: "Yes",
          ncrTagged: "N/A",
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "passedAll",
        message: "A line is FAIL: answer No",
      }),
      expect.objectContaining({ field: "ncrTagged" }),
    ])
  })

  it("locks as Failed when the LE approves a run with a failed load line", async () => {
    await lockChecklist()
    await lockVisualRun()
    await lockAuditRun()

    const submitted = await submitTest({
      functionalTests: [functional("PASS")],
      loadTests: [loaded("PASS", 0.2), loaded("FAIL", 0.7)],
      passedAll: "No",
      ncrTagged: "Yes",
    })

    expect(submitted.state).toBe("submitted")

    const locked = await signField({
      ctx: { database, actor: le },
      input: { recordId: submitted.id, fieldKey: "leSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(await latestRun(database, projectId, "D9.4")).toMatchObject({
      cycle: 1,
      result: "Failed",
    })
  })
})
