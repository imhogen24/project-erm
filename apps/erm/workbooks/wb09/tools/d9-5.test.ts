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
import { openNcrs } from "@/server/quality/ncrs"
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

// D9.2's Run 1 locks with the weld spatter and the paint failing, which
// raises two NCRs.
async function lockFailedRun() {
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
        checks: surfaceChecks.map((row, index) =>
          index === 1 || index === 2
            ? {
                ...row,
                result: "Fail",
                location: index === 1 ? "Hopper weld seam" : "Left side panel",
                severity: index === 1 ? "High" : "Low",
                action: index === 1 ? "Grind smooth" : "Respray",
              }
            : { ...row, result: "Pass", severity: "N/A" }
        ),
        passedVisual: "No",
        ncrIssued: "Yes",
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

// The answers the form sends: everything but what the system fills.
const written = (payload: JsonObject) =>
  Object.fromEntries(
    Object.entries(payload).filter(
      ([key]) =>
        ![
          "ncrNumber",
          "failedRef",
          "failedCycle",
          "failedTool",
          "failedLine",
        ].includes(key)
    )
  )

// The QA completes the NCR and submits it.
async function submitNcr(cycle: number, values: JsonObject) {
  const ncr = await runOf("D9.5", cycle)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.5",
      cycle,
      values: { ...written(ncr.payload), ...values },
      expectedUpdatedAt: ncr.updatedAt,
    },
  })

  return submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

// The LE writes the root cause and decision, then signs.
async function decide(id: string, values: JsonObject) {
  const ncr = await getRecord({
    ctx: { database, actor: le },
    input: { recordId: id },
  })

  await saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "D9.5",
      cycle: ncr.cycle,
      values: { ...written(ncr.payload), ...values },
      expectedUpdatedAt: ncr.updatedAt,
    },
  })

  return signField({
    ctx: { database, actor: le },
    input: { recordId: id, fieldKey: "leSignature" },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  qa = await addPerson("Kojo Asante", ["QA"])
  le = await addPerson("Efua Mensah", ["LE"])
  pm = await addPerson("Ama Boateng", ["PM"])
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D7.7', 1, 'locked', '{}', now()), ($1, 'D8.6', 1, 'locked', '{\"machineLocation\": \"Testing Bay 2\"}', now())",
    [projectId]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D9.5 Non-Conformance Report", () => {
  it("raises one NCR per failed line as a run locks, numbered in order and filled from its line, and tells the QA", async () => {
    await lockChecklist()
    await lockFailedRun()

    const year = String(new Date().getUTCFullYear() % 100).padStart(2, "0")

    const [first, second] = [await runOf("D9.5", 1), await runOf("D9.5", 2)]

    expect(first.payload).toMatchObject({
      ncrNumber: `IMHO-NCR-${year}-001`,
      raisedBy: "Kojo Asante",
      phase: "D9.2 Visual Inspection Log",
      failedRef: "D9.2 · Run 1 · Item 2.2",
      item: "Weld Spatter & Slag Removal",
      description:
        "Defect at Hopper weld seam; severity High; corrective action: Grind smooth",
    })
    expect(second.payload).toMatchObject({
      ncrNumber: `IMHO-NCR-${year}-002`,
      failedRef: "D9.2 · Run 1 · Item 2.3",
      item: "Coating & Paint Uniformity",
    })
    expect(
      (await listNotifications(database, qa, { unreadOnly: true })).filter(
        (each) => each.title === "D9.5 was raised"
      )
    ).toHaveLength(2)
    expect(
      (await openNcrs(database, projectId)).map((each) => each.cycle)
    ).toEqual([1, 2])
    await expect(
      createRecord({
        ctx: { database, actor: qa },
        input: { projectId, toolId: "D9.5" },
      })
    ).rejects.toThrow("D9.5 records are raised by the app")
  })

  it("needs the red tag on a CRITICAL part, and the root cause and a routing in step with the decision before the LE signs", async () => {
    await lockChecklist()
    await lockFailedRun()

    expect(
      await refusal(submitNcr(1, { severity: "CRITICAL", redTag: "No" }))
    ).toEqual([
      expect.objectContaining({
        field: "severity",
        message:
          'Apply the red "DO NOT USE" tag to a CRITICAL part before submitting',
      }),
    ])

    const submitted = await submitNcr(1, {
      severity: "CRITICAL",
      redTag: "Yes",
    })

    expect(submitted.state).toBe("submitted")
    expect(await refusal(decide(submitted.id, {}))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "rootCause" }),
        expect.objectContaining({ field: "decision" }),
      ])
    )
    expect(
      await refusal(
        decide(submitted.id, {
          rootCause: "Spatter guard left off the torch",
          decision: "REWORK",
          routed: "No",
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "decision",
        message: "A fix goes to the shop floor on a D9.6: answer Yes",
      }),
    ])
  })

  it("keeps a fix open, closes USE AS-IS as waived, and tells the PM the decision", async () => {
    await lockChecklist()
    await lockFailedRun()

    const rework = await submitNcr(1, { severity: "MAJOR", redTag: "Yes" })
    const waived = await submitNcr(2, { severity: "MINOR", redTag: "No" })

    const reworked = await decide(rework.id, {
      rootCause: "Spatter guard left off the torch",
      decision: "REWORK",
      routed: "Yes",
    })

    const used = await decide(waived.id, {
      rootCause: "Cosmetic only; client accepted by email",
      decision: "USE AS-IS (Requires Client Waiver)",
      routed: "No",
    })

    expect([reworked.state, used.state]).toEqual(["locked", "locked"])
    expect(
      (await openNcrs(database, projectId)).map((each) => each.cycle)
    ).toEqual([1])

    // Run 2 passes the reworked weld spatter, which closes its NCR.
    const next = await database.transaction((transaction) =>
      unsafeStartNextRun({
        ctx: { transaction },
        input: { projectId, toolId: "D9.2" },
      })
    )

    const saved = await saveDraft({
      ctx: { database, actor: qa },
      input: {
        projectId,
        toolId: "D9.2",
        cycle: 2,
        values: {
          qaOfficer: "Kojo Asante",
          timeStarted: "10:00",
          inspectionDate: "2027-07-09",
          method: "Visual",
          checks: surfaceChecks.map((row) => ({
            ...row,
            result: "Pass",
            severity: "N/A",
          })),
          passedVisual: "Yes",
          ncrIssued: "N/A",
        },
        expectedUpdatedAt: next.record.updatedAt,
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

    expect(await openNcrs(database, projectId)).toEqual([])
    expect(
      (await listNotifications(database, pm, { unreadOnly: true })).map(
        (each) => each.text
      )
    ).toEqual(
      expect.arrayContaining([expect.stringContaining("was decided: REWORK")])
    )
  })
})
