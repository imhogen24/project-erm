import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { prepChecks } from "@/lib/qa-checklist"
import { surfaceChecks } from "@/lib/visual-inspection"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { latestRun } from "@imhogen/engine/records/runs"
import { recordListOf } from "@imhogen/engine/records/many"
import { createRecord } from "@imhogen/engine/records/create-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { unsafeStartNextRun } from "@imhogen/engine/records/start-next-run"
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

const tableRows = z.array(z.record(z.string(), z.json())).catch([])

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

// The five checks, each Pass unless a failing one is given.
const checks = (failing?: { row: number; severity: string }) =>
  surfaceChecks.map((row, index) =>
    index === failing?.row
      ? {
          ...row,
          result: "Fail",
          location: "Bottom edge of chassis",
          severity: failing.severity,
          action: "Grind smooth",
        }
      : { ...row, result: "Pass", severity: "N/A" }
  )

const answered = (failing?: { row: number; severity: string }) => ({
  qaOfficer: "Kojo Asante",
  timeStarted: "09:30",
  inspectionDate: "2027-07-06",
  method: "Visual",
  checks: checks(failing),
  passedVisual: failing?.severity === "High" ? "No" : "Yes",
  ncrIssued: failing ? "Yes" : "N/A",
})

async function runOf(cycle: number) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D9.2' AND cycle = $2",
    [projectId, cycle]
  )

  return getRecord({
    ctx: { database, actor: qa },
    input: { recordId: rows[0]!.id },
  })
}

async function answer(cycle: number, values: JsonObject) {
  const run = await runOf(cycle)

  return saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.2",
      cycle,
      values,
      expectedUpdatedAt: run.updatedAt,
    },
  })
}

async function lockRun(cycle: number, values: JsonObject) {
  const saved = await answer(cycle, values)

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

describe("D9.2 Visual Inspection Log", () => {
  it("starts Run 1 once D9.1 locks, on the project's QA, today and the five checks, and tells the QA", async () => {
    expect(await latestRun(database, projectId, "D9.2")).toBeUndefined()

    await lockChecklist()

    const run = await runOf(1)

    expect(run.state).toBe("draft")
    expect(run.payload).toMatchObject({
      run: 1,
      qaOfficer: "Kojo Asante",
      inspectionDate: new Date().toISOString().slice(0, 10),
    })
    expect(tableRows.parse(run.payload.checks)).toEqual(
      surfaceChecks.map((row) =>
        expect.objectContaining({ ...row, severity: "N/A" })
      )
    )
    expect(
      (await listNotifications(database, qa, { unreadOnly: true })).map(
        (each) => each.title
      )
    ).toEqual(expect.arrayContaining([expect.stringContaining("D9.2")]))
    expect(await can(database, le, projectId, "D9.2", "read")).toBe(true)
    expect(await can(database, le, projectId, "D9.2", "write")).toBe(false)
  })

  it("is never started by a person", async () => {
    await lockChecklist()

    await expect(
      createRecord({
        ctx: { database, actor: qa },
        input: { projectId, toolId: "D9.2" },
      })
    ).rejects.toThrow("D9.2 runs are started by the app")
    expect((await recordListOf(database, qa, projectId, "D9.2")).raisable).toBe(
      null
    )
  })

  it("needs a failed check's details and severity, and 3.0 in step with the checks", async () => {
    await lockChecklist()

    const bare = await answer(1, {
      ...answered(),
      checks: checks().map((row, index) =>
        index === 1 ? { ...row, result: "Fail" } : row
      ),
    })

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: bare.id, fieldKey: "qaSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: qa },
          input: { recordId: bare.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "checks", row: 1, column: "location" }),
      expect.objectContaining({ field: "checks", row: 1, column: "action" }),
    ])

    const unrated = await answer(1, {
      ...answered({ row: 1, severity: "N/A" }),
      ncrIssued: "N/A",
    })

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: unrated.id, fieldKey: "qaSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: qa },
          input: { recordId: unrated.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "checks",
        row: 1,
        message: "Give the failed check's severity",
      }),
      expect.objectContaining({
        field: "ncrIssued",
        message:
          "Answer Yes: an NCR is raised for each failed check as the run locks",
      }),
    ])

    const high = await answer(1, {
      ...answered({ row: 0, severity: "High" }),
      passedVisual: "Yes",
    })

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: high.id, fieldKey: "qaSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: qa },
          input: { recordId: high.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "passedVisual",
        message: "A High severity defect failed: answer No",
      }),
    ])

    const passed = await answer(1, { ...answered(), ncrIssued: "Yes" })

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: passed.id, fieldKey: "qaSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: qa },
          input: { recordId: passed.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "ncrIssued",
        message: "Answer N/A: every check passed",
      }),
    ])
  })

  it("locks a failed run as Failed, starts the next on its answers, and locks that one as Passed", async () => {
    await lockChecklist()

    const failed = await lockRun(1, answered({ row: 0, severity: "Med" }))

    expect(failed.state).toBe("locked")
    expect(await latestRun(database, projectId, "D9.2")).toMatchObject({
      cycle: 1,
      result: "Failed",
    })

    const next = await database.transaction((transaction) =>
      unsafeStartNextRun({
        ctx: { transaction },
        input: { projectId, toolId: "D9.2" },
      })
    )

    expect(next.record.cycle).toBe(2)
    expect(next.record.payload).toMatchObject({
      run: 2,
      checks: checks({ row: 0, severity: "Med" }),
      passedVisual: "Yes",
    })
    expect(next.record.payload).not.toHaveProperty("qaSignature")
    await expect(
      database.transaction((transaction) =>
        unsafeStartNextRun({
          ctx: { transaction },
          input: { projectId, toolId: "D9.2" },
        })
      )
    ).rejects.toThrow("Run 2 of D9.2 is still open")

    await lockRun(2, answered())

    expect(await latestRun(database, projectId, "D9.2")).toMatchObject({
      cycle: 2,
      result: "Passed",
    })

    const list = await recordListOf(database, qa, projectId, "D9.2")

    expect(
      list.groups.flatMap((group) =>
        group.records.map((record) =>
          record.values.map((each) => each.value).join(" | ")
        )
      )
    ).toEqual([
      "1 | 6 Jul 2027 | Kojo Asante | Failed",
      "2 | 6 Jul 2027 | Kojo Asante | Passed",
    ])
  })
})
