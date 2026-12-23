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
import { createRecord } from "@imhogen/engine/records/create-record"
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

let ws: string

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

// The QA submits NCR `cycle` and the LE decides it, which locks it.
async function decideNcr(cycle: number, decision: string) {
  const submitted = await submitNcr(cycle, { severity: "MAJOR", redTag: "Yes" })

  return decide(submitted.id, {
    rootCause: "Spatter guard left off the torch",
    decision,
    routed: decision.startsWith("USE AS-IS") ? "No" : "Yes",
  })
}

// The WS fills in rework order `cycle`, done on `completedOn`.
async function fillOrder(cycle: number, completedOn = "2099-01-02") {
  const order = await runOf("D9.6", cycle)

  return saveDraft({
    ctx: { database, actor: ws },
    input: {
      projectId,
      toolId: "D9.6",
      cycle,
      values: {
        ...written(order.payload),
        supervisor: "Yaw Darko",
        tools: "Angle grinder, MIG welder",
        hours: 2.5,
        completedOn,
        technician: "Kofi Tetteh",
        readyForTesting: "Yes",
      },
      expectedUpdatedAt: order.updatedAt,
    },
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
          "ncrCycle",
          "wsSignature",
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
  ws = await addPerson("Yaw Darko", ["WS"])
  await addPerson("Kofi Tetteh", ["T"])
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D7.7', 1, 'locked', '{}', now()), ($1, 'D8.6', 1, 'locked', '{\"machineLocation\": \"Testing Bay 2\"}', now())",
    [projectId]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D9.6 Rework Action Order", () => {
  it("starts one order for an NCR decided as a fix, none for USE AS-IS, and tells the WS", async () => {
    await lockChecklist()
    await lockFailedRun()
    await decideNcr(1, "REWORK")
    await decideNcr(2, "USE AS-IS (Requires Client Waiver)")

    const year = String(new Date().getUTCFullYear() % 100).padStart(2, "0")

    const order = await runOf("D9.6", 1)

    expect(order.payload).toMatchObject({
      ncrNumber: `IMHO-NCR-${year}-001`,
      ncrCycle: 1,
      issuedBy: "Efua Mensah",
      action: "REWORK: Spatter guard left off the torch",
    })
    expect(
      (
        await database.pool.query(
          "SELECT 1 FROM tool_records WHERE project_id = $1 AND tool_id = 'D9.6'",
          [projectId]
        )
      ).rowCount
    ).toBe(1)
    expect(
      (await listNotifications(database, ws, { unreadOnly: true })).filter(
        (each) => each.title === "D9.6 was raised"
      )
    ).toHaveLength(1)
    await expect(
      createRecord({
        ctx: { database, actor: ws },
        input: { projectId, toolId: "D9.6" },
      })
    ).rejects.toThrow("D9.6 records are raised by the app")
  })

  it("needs the sign-off, 4.0 Yes and a completion on or after the issue date, and only the QA signs the red tag off", async () => {
    await lockChecklist()
    await lockFailedRun()
    await decideNcr(1, "REWORK")

    const early = await fillOrder(1, "2000-01-01")

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: early.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "wsSignature" }),
      ])
    )

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: early.id, fieldKey: "wsSignature" },
    })
    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: early.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "completedOn",
        message: "The rework can't be completed before the order was issued",
      }),
    ])

    const filled = await fillOrder(1)

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: filled.id, fieldKey: "wsSignature" },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: filled.id },
    })

    expect(submitted.state).toBe("submitted")
    await expect(
      signField({
        ctx: { database, actor: ws },
        input: { recordId: submitted.id, fieldKey: "redTagRemoved" },
      })
    ).rejects.toThrow("Only QA may sign Red Tag Removed? (QA)")
    await expect(
      signField({
        ctx: { database, actor: le },
        input: { recordId: submitted.id, fieldKey: "leSignature" },
      })
    ).rejects.toThrow(
      "Lead Engineer Approval is signed after Red Tag Removed? (QA)"
    )
    await expect(
      saveDraft({
        ctx: { database, actor: qa },
        input: {
          projectId,
          toolId: "D9.6",
          cycle: 1,
          values: { tools: "Angle grinder" },
        },
      })
    ).rejects.toThrow("This person may not write D9.6 on this project")
  })

  it("starts the next run of the failed inspection once the LE approves, and tells the QA", async () => {
    await lockChecklist()
    await lockFailedRun()
    await decideNcr(1, "REWORK")

    const filled = await fillOrder(1)

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: filled.id, fieldKey: "wsSignature" },
    })
    await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: filled.id },
    })
    await signField({
      ctx: { database, actor: qa },
      input: { recordId: filled.id, fieldKey: "redTagRemoved" },
    })

    const locked = await signField({
      ctx: { database, actor: le },
      input: { recordId: filled.id, fieldKey: "leSignature" },
    })

    expect(locked.state).toBe("locked")

    const run = await runOf("D9.2", 2)

    expect(run.state).toBe("draft")
    expect(
      (await listNotifications(database, qa, { unreadOnly: true })).map(
        (each) => each.title
      )
    ).toContain("D9.2 Run 2 is open")

    // A second order locking while Run 2 is open leaves the line to Run 2.
    await decideNcr(2, "REPAIR")

    const second = await fillOrder(2)

    await signField({
      ctx: { database, actor: ws },
      input: { recordId: second.id, fieldKey: "wsSignature" },
    })
    await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: second.id },
    })
    await signField({
      ctx: { database, actor: qa },
      input: { recordId: second.id, fieldKey: "redTagRemoved" },
    })
    expect(
      (
        await signField({
          ctx: { database, actor: le },
          input: { recordId: second.id, fieldKey: "leSignature" },
        })
      ).state
    ).toBe("locked")
    expect(
      (
        await database.pool.query(
          "SELECT cycle FROM tool_records WHERE project_id = $1 AND tool_id = 'D9.2' ORDER BY cycle",
          [projectId]
        )
      ).rows.map((row) => row.cycle)
    ).toEqual([1, 2])
  })
})
