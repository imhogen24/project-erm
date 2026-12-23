import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { competencyTasks } from "@/lib/competency-log"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { raiseRecord, recordListOf } from "@imhogen/engine/records/many"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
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

const KWAME = "Kwame Asante"

const EFUA = "Efua Mensah"

let projectId: string

let lfe: string

let pm: string

let client: string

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

async function lock(toolId: string, payload: JsonObject = {}) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', $3, now())",
    [projectId, toolId, payload]
  )
}

// A picture uploaded to the project by `person`, as the signing pad does.
async function upload(person: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, 'signature.png', 1200, 'image/png', $2, $3) RETURNING id",
    [`key-${Math.random()}`, person, projectId]
  )

  return `file:${rows[0]!.id}`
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

// The four tasks observed, initialled and at `status`.
const observed = (status = "Pass") =>
  competencyTasks.map(({ task, example }) => ({
    task,
    observation: example,
    status,
    initials: "KA",
  }))

async function raised(operator = KWAME) {
  const cycle = await raiseRecord(
    database,
    lfe,
    projectId,
    "D12.2",
    operator,
    "Prince Ayivor"
  )

  const { rows } = await database.pool.query<{ payload: JsonObject }>(
    "SELECT payload FROM tool_records WHERE project_id = $1 AND tool_id = 'D12.2' AND cycle = $2",
    [projectId, cycle]
  )

  return { cycle, start: rows[0]!.payload }
}

// Saved over the record as it stands now, as the screen showing it would.
async function saved(cycle: number, start: JsonObject, values: JsonObject) {
  const { rows } = await database.pool.query<{ updated_at: Date }>(
    "SELECT updated_at FROM tool_records WHERE project_id = $1 AND tool_id = 'D12.2' AND cycle = $2",
    [projectId, cycle]
  )

  return saveDraft({
    ctx: { database, actor: lfe },
    input: {
      projectId,
      toolId: "D12.2",
      cycle,
      expectedUpdatedAt: rows[0]?.updated_at,
      values: {
        // The operator it was raised for is the system's.
        ...Object.fromEntries(
          Object.entries(start).filter(([key]) => key !== "operator")
        ),
        evaluationDate: today,
        tasks: observed(),
        ...values,
      },
    },
  })
}

async function signBoth(record: ToolRecord) {
  const operator = await signField({
    ctx: { database, actor: lfe },
    input: {
      recordId: record.id,
      fieldKey: "operatorSignature",
      given: { name: KWAME, drawing: await upload(lfe) },
    },
  })

  return signField({
    ctx: { database, actor: lfe },
    input: {
      recordId: operator.id,
      fieldKey: "managerSignature",
      given: {
        name: "Ama Mensah",
        drawing: await upload(lfe),
      },
    },
  })
}

const told = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (notice) => `${notice.title}: ${notice.text}`
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
  )

  projectId = rows[0]!.id
  lfe = await addPerson("Prince Ayivor", ["LFE"])
  pm = await addPerson("Abena Boateng", ["PM"])
  client = await addPerson("Ama Mensah", ["Client"])

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, submission, received_at, project_id) SELECT request_id, service_track, $2, now(), id FROM projects WHERE id = $1",
    [
      projectId,
      JSON.stringify({
        organization_name: "Accra Meats Ltd",
        contact_person: "Ama Mensah",
      }),
    ]
  )

  // Workbook 12 is open, and D11.3 trained two operators.
  await lock("D10.6")
  await lock("D11.5")
  await lock("D11.3", {
    operators: [
      { operatorName: KWAME, jobTitle: "Line Operator" },
      { operatorName: EFUA, jobTitle: "Floor Manager" },
    ],
  })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D12.2 Operator Competency Log", () => {
  it("opens once D12.1 locks, raising one record for each operator D11.3 trained", async () => {
    expect((await toolStatus(database, projectId, "D12.2")).missing).toEqual([
      "D12.1 is not locked yet",
    ])
    expect(
      (await recordListOf(database, lfe, projectId, "D12.2")).raisable
    ).toBeNull()

    await lock("D12.1", { scheduledDate: "2027-03-10" })

    expect(
      (await recordListOf(database, lfe, projectId, "D12.2")).raisable
    ).toEqual([KWAME, EFUA])

    const { cycle, start } = await raised()

    expect(cycle).toBe(1)
    expect(start).toEqual({
      operator: KWAME,
      evaluatingEngineer: "Prince Ayivor",
      evaluationDate: "2027-03-10",
      operatorName: KWAME,
      jobTitle: "Line Operator",
      tasks: competencyTasks.map(({ task }) => ({ task })),
    })
    expect(await systemValuesOf(database, projectId, "D12.2", null)).toEqual({
      clientOrganization: "Accra Meats Ltd",
      machineName: "Meat Slicer",
      clientContact: "Ama Mensah",
    })

    // Kwame has a record, so only Efua is left, and the client only reads.
    expect(
      (await recordListOf(database, lfe, projectId, "D12.2")).raisable
    ).toEqual([EFUA])
    expect(
      (await recordListOf(database, client, projectId, "D12.2")).raisable
    ).toBeNull()
  })

  it("refuses an evaluation before the training day", async () => {
    await lock("D12.1", { scheduledDate: "2027-03-10" })

    const { cycle, start } = await raised()

    const draft = await signBoth(
      await saved(cycle, start, { evaluationDate: "2027-03-09" })
    )

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: lfe },
          input: { recordId: draft.id },
        })
      )
    ).toEqual([
      {
        field: "evaluationDate",
        message: "Can't be before the training on 10 Mar 2027",
      },
    ])
  })

  it("signs only with every task passed, and an edit clears both signatures", async () => {
    await lock("D12.1", { scheduledDate: today })

    const { cycle, start } = await raised()

    const retraining = await saved(cycle, start, {
      tasks: observed().map((row, index) =>
        index === 1 ? { ...row, status: "Needs Retraining" } : row
      ),
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: lfe },
          input: {
            recordId: retraining.id,
            fieldKey: "operatorSignature",
            given: { name: KWAME, drawing: await upload(lfe) },
          },
        })
      )
    ).toEqual([
      { field: "tasks", message: "Every task must be at Pass before signing" },
    ])
    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: lfe },
          input: { recordId: retraining.id },
        })
      )
    ).toContainEqual(
      expect.objectContaining({
        field: "tasks",
        message: expect.stringContaining(
          "Retrain the operator and set each task to Pass"
        ),
      })
    )

    // Retrained, both sign; changing a task afterwards clears both.
    const passed = await saved(cycle, start, {})
    const signed = await signBoth(passed)

    expect(signed.payload.operatorSignature).toMatchObject({
      signedBy: KWAME,
      heldBy: lfe,
    })
    expect(signed.payload.managerSignature).toMatchObject({
      signedBy: "Ama Mensah",
    })

    const edited = await saved(cycle, start, {
      tasks: observed().map((row, index) =>
        index === 0 ? { ...row, observation: "Cleared all faults." } : row
      ),
    })

    expect(edited.payload.operatorSignature).toBeUndefined()
    expect(edited.payload.managerSignature).toBeUndefined()
  })

  it("needs initials and both signatures, then locks on submit and tells the PM", async () => {
    await lock("D12.1", { scheduledDate: today })

    const { cycle, start } = await raised()

    const draft = await saved(cycle, start, {
      tasks: observed().map((row, index) =>
        index === 3 ? { ...row, initials: "" } : row
      ),
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: lfe },
          input: { recordId: draft.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "tasks", row: 3, column: "initials" }),
    ])

    const unsigned = await saved(cycle, start, {})

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: lfe },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([
      { field: "operatorSignature", message: "The operator must sign" },
      { field: "managerSignature", message: "The client's manager must sign" },
    ])

    const signed = await signBoth(unsigned)

    expect(
      await systemValuesOf(database, projectId, "D12.2", signed)
    ).toMatchObject({
      operatorSignedDate: today,
      managerSignedDate: today,
    })

    const locked = await submitRecord({
      ctx: { database, actor: lfe },
      input: { recordId: signed.id },
    })

    expect(locked.state).toBe("locked")
    expect(await told(pm)).toContain(
      `D12.2 is approved: Operator Competency Log on Meat Slicer: ${KWAME} was assessed as competent to operate the machine.`
    )

    // The list shows each operator with their result.
    expect(
      (await recordListOf(database, pm, projectId, "D12.2")).groups
    ).toEqual([
      {
        raisedFor: KWAME,
        records: [
          {
            cycle: 1,
            state: "locked",
            values: [
              { label: "Operator Name", value: KWAME },
              { label: "Evaluation Date", value: expect.any(String) },
              { label: "Tasks evaluated", value: "4 of 4 Pass" },
            ],
          },
        ],
      },
    ])
  })
})
