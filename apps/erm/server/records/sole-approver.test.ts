import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { ProjectStatus, Role } from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { withdrawRecord } from "@imhogen/engine/records/withdraw-record"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"

const database = createTestDatabase()

tools.registerTool(
  defineTool({
    id: "D1.11",
    name: "Risk Assessment Sheet",
    workbook: "wb01",
    fields: [
      {
        key: "primaryObjective",
        label: "Primary Review Objective",
        type: "longText",
        required: true,
      },
      {
        key: "assessorSignature",
        label: "Assessor Signature",
        type: "signature",
        signedBy: ["LE"],
      },
    ],
  })
)

tools.registerTool(
  defineTool({
    id: "D6.5.4",
    name: "QA Check",
    workbook: "wb01",
    approvers: ["HE"],
    fields: [{ key: "notes", label: "Notes", type: "text" }],
  })
)

tools.registerTool(
  defineTool({
    id: "D8.3",
    name: "Safety Briefing",
    workbook: "wb01",
    locksWhenRowsSigned: "briefing",
    fields: [
      {
        key: "briefing",
        label: "Briefing",
        type: "table",
        required: true,
        columns: [
          {
            key: "person",
            label: "Person",
            type: "select",
            options: [],
            required: true,
            optionsFromPeople: { from: "project" },
          },
          {
            key: "sig",
            label: "Signature",
            type: "signature",
            signedByColumn: "person",
          },
        ],
      },
    ],
  })
)

loadUnorderedWorkflow({
  wb01: ["D1.11", "D6.5.4", "D8.3"],
})

async function addPerson(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replaceAll(/\s+/g, "-")}-${Math.random()}@imhogen.test`]
  )

  return rows[0]!.id
}

async function addProject(status: ProjectStatus = "active") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track, status) VALUES ('Cassava Dryer', $1, 'Tier_1', $2) RETURNING id",
    [`T1-${crypto.randomUUID()}`, status]
  )

  return rows[0]!.id
}

async function hold(personId: string, projectId: string, role: Role) {
  await database.pool.query(
    "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
    [personId, projectId, role]
  )
}

async function removeRole(personId: string, projectId: string, role: Role) {
  await database.pool.query(
    "DELETE FROM person_project_roles WHERE person_id = $1 AND project_id = $2 AND role = $3",
    [personId, projectId, role]
  )
}

function riskPayload(signerId: string) {
  return {
    primaryObjective: "Assess schedule and commercial risk.",
    assessorSignature: {
      signedBy: signerId,
      signedAt: "2026-10-02T10:00:00.000Z",
    },
  }
}

async function insertSubmittedD111(
  projectId: string,
  submittedBy: string,
  state: "draft" | "submitted" | "locked" = "submitted"
) {
  const { rows } = await database.pool.query<{ id: string }>(
    `INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_by, submitted_at)
     VALUES ($1, 'D1.11', 1, $2, $3::jsonb, $4, now())
     RETURNING id`,
    [projectId, state, JSON.stringify(riskPayload(submittedBy)), submittedBy]
  )

  return rows[0]!.id
}

beforeEach(async () => {
  await resetTestData(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("sole approver on getRecordScreen", () => {
  it("reports onlyApprover to the submitter and to other readers when the only approver submitted it", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")
    const kojo = await addPerson("Kojo Antwi")

    await hold(ama, project, "PM")
    await hold(ama, project, "LE")
    await hold(kojo, project, "LE")

    await insertSubmittedD111(project, ama)

    const forAma = await getRecordScreen(database, ama, project, "D1.11")
    const forKojo = await getRecordScreen(database, kojo, project, "D1.11")

    expect(forAma.can.approve).toBe(false)
    expect(forAma.can.withdraw).toBe(true)
    expect(forAma.onlyApprover).toEqual({
      personId: ama,
      name: "Ama Owusu",
      isActor: true,
    })

    expect(forKojo.can.approve).toBe(false)
    expect(forKojo.can.withdraw).toBe(false)
    expect(forKojo.onlyApprover).toEqual({
      personId: ama,
      name: "Ama Owusu",
      isActor: false,
    })
  })

  it("says nothing when another person may approve, when nobody holds the approving role, or when the project is not active", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")
    const secondPm = await addPerson("Esi Mensah")
    const kojo = await addPerson("Kojo Antwi")

    await hold(ama, project, "PM")
    await hold(ama, project, "LE")
    await hold(secondPm, project, "PM")
    await hold(kojo, project, "LE")
    await insertSubmittedD111(project, ama)

    // Another person can approve.
    expect(
      (await getRecordScreen(database, ama, project, "D1.11")).onlyApprover
    ).toBeNull()
    expect(
      (await getRecordScreen(database, secondPm, project, "D1.11")).can.approve
    ).toBe(true)

    // Nobody holds PM.
    await removeRole(ama, project, "PM")
    await removeRole(secondPm, project, "PM")
    expect(
      (await getRecordScreen(database, ama, project, "D1.11")).onlyApprover
    ).toBeNull()

    // Project is not active.
    const heldProject = await addProject("on_hold")
    await hold(ama, heldProject, "PM")
    await hold(ama, heldProject, "LE")
    await insertSubmittedD111(heldProject, ama)

    expect(
      (await getRecordScreen(database, ama, heldProject, "D1.11")).onlyApprover
    ).toBeNull()
  })

  it("says nothing for a tool with no approver or when a tool names a different approver", async () => {
    const project = await addProject()
    const le = await addPerson("Kojo Antwi")
    const ws = await addPerson("Daniel Amoako")

    // D8.3 locks when rows are signed, so roleAllows(..., "approve") is false.
    await hold(ws, project, "WS")
    await database.pool.query(
      `INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_by, submitted_at)
       VALUES ($1, 'D8.3', 1, 'submitted', '{}'::jsonb, $2, now())`,
      [project, ws]
    )
    expect(
      (await getRecordScreen(database, ws, project, "D8.3")).onlyApprover
    ).toBeNull()

    // D6.5.4 names HE as its only approver (though LE has RA in the matrix).
    await hold(le, project, "LE")
    await database.pool.query(
      `INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_by, submitted_at)
       VALUES ($1, 'D6.5.4', 1, 'submitted', '{}'::jsonb, $2, now())`,
      [project, le]
    )
    expect(
      (await getRecordScreen(database, le, project, "D6.5.4")).onlyApprover
    ).toBeNull()
  })
})

describe("the way out after IT/Admin fixes the team", () => {
  it("way 1: another person becomes PM and approves D1.11", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")
    const newPm = await addPerson("Esi Mensah")

    await hold(ama, project, "PM")
    await hold(ama, project, "LE")
    const recordId = await insertSubmittedD111(project, ama)

    await removeRole(ama, project, "PM")
    await hold(newPm, project, "PM")

    const screen = await getRecordScreen(database, newPm, project, "D1.11")
    expect(screen.can.approve).toBe(true)
    expect(screen.onlyApprover).toBeNull()

    const approved = await approveRecord({
      ctx: { database, actor: newPm },
      input: { recordId },
    })

    expect(approved.state).toBe("locked")
  })

  it("way 2: PM loses LE, withdraws D1.11 (clearing signatures with audit), remaining LE signs and submits, and PM approves", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")
    const kojo = await addPerson("Kojo Antwi")

    await hold(ama, project, "PM")
    await hold(ama, project, "LE")
    await hold(kojo, project, "LE")
    const recordId = await insertSubmittedD111(project, ama)

    // IT/Admin removes Ama from LE.
    await removeRole(ama, project, "LE")

    // Ama can still withdraw because she holds the approving role, and Kojo cannot.
    const amaScreen = await getRecordScreen(database, ama, project, "D1.11")
    const kojoScreen = await getRecordScreen(database, kojo, project, "D1.11")

    expect(amaScreen.can.withdraw).toBe(true)
    expect(amaScreen.onlyApprover).toEqual({
      personId: ama,
      name: "Ama Owusu",
      isActor: true,
    })
    expect(kojoScreen.can.withdraw).toBe(false)

    await expect(
      withdrawRecord({
        ctx: { database, actor: kojo },
        input: { recordId },
      })
    ).rejects.toThrow(PermissionDeniedError)

    const withdrawn = await withdrawRecord({
      ctx: { database, actor: ama },
      input: { recordId },
    })

    expect(withdrawn.state).toBe("draft")
    expect(withdrawn.payload.assessorSignature).toBeUndefined()

    const { rows: clearedAudit } = await database.pool.query<{
      actor_id: string
      field: string
      reason: string | null
    }>(
      `SELECT actor_id, field, reason
         FROM audit_log
        WHERE record_id = $1 AND action = 'updated' AND field = 'payload.assessorSignature'`,
      [recordId]
    )

    expect(clearedAudit).toHaveLength(1)
    expect(clearedAudit[0]?.actor_id).toBe(ama)
    expect(clearedAudit[0]?.reason).toMatch(/Signatures cleared/)

    // Kojo (the remaining LE) signs and submits.
    await signField({
      ctx: { database, actor: kojo },
      input: { recordId, fieldKey: "assessorSignature" },
    })

    const resubmitted = await submitRecord({
      ctx: { database, actor: kojo },
      input: { recordId },
    })

    expect(resubmitted.state).toBe("submitted")

    // Now Ama sees Approve and no stuck message, and can approve.
    const amaAfter = await getRecordScreen(database, ama, project, "D1.11")
    expect(amaAfter.can.approve).toBe(true)
    expect(amaAfter.onlyApprover).toBeNull()

    const locked = await approveRecord({
      ctx: { database, actor: ama },
      input: { recordId },
    })

    expect(locked.state).toBe("locked")
  })

  it("keeps signatures when the submitter still holds the writing role, and refuses someone with neither write nor approve", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")

    await hold(ama, project, "LE")
    const recordId = await insertSubmittedD111(project, ama)

    const withdrawn = await withdrawRecord({
      ctx: { database, actor: ama },
      input: { recordId },
    })

    expect(withdrawn.payload.assessorSignature).toBeDefined()

    // Re-submit, then take Ama off LE and leave her only as OM (read-only).
    await submitRecord({
      ctx: { database, actor: ama },
      input: { recordId },
    })
    await removeRole(ama, project, "LE")
    await hold(ama, project, "OM")

    expect(
      (await getRecordScreen(database, ama, project, "D1.11")).can.withdraw
    ).toBe(false)
    await expect(
      withdrawRecord({
        ctx: { database, actor: ama },
        input: { recordId },
      })
    ).rejects.toThrow(PermissionDeniedError)
    expect(
      (
        await getRecord({
          ctx: { database, actor: ama },
          input: { recordId },
        })
      ).state
    ).toBe("submitted")
  })
})
