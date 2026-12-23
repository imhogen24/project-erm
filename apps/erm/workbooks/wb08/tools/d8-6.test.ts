import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { qaChecks, supervisorChecks } from "@/lib/completion-notice"
import { completionValues } from "@/server/fabrication/completion"
import { addWorkCell, workCellList } from "@/server/fabrication/hub"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const BATCH = "Main Chassis Frame"

const SECOND = "Hopper Assembly"

let projectId: string

let ws: string

let qa: string

let le: string

let pm: string

let client: string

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

    if (role !== "Client") {
      await database.pool.query(
        "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
        [rows[0]!.id, role]
      )
    }
  }

  return rows[0]!.id
}

async function addRecord(
  toolId: string,
  state: string,
  payload: JsonObject,
  cycle = 1,
  lockedSecondsAgo = 60
) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, $3, $4::text::record_state, $5, CASE WHEN $4::text = 'locked' THEN now() - make_interval(secs => $6) END)",
    [projectId, toolId, cycle, state, payload, lockedSecondsAgo]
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

const tableRows = z.array(z.record(z.string(), z.json())).catch([])

// The checklist rows as the form sends them: each fixed row with a status.
const marked = (
  rows: { task: string; assignee: string }[],
  ...statuses: string[]
) => rows.map((row, index) => ({ ...row, status: statuses[index] ?? "Done" }))

const filled: JsonObject = {
  supervisorChecks: marked(supervisorChecks),
  machineLocation: "Testing Bay 2",
  targetDate: "2099-07-05",
  closed: "Yes",
}

const systemKeys = new Set([
  "supervisor",
  "projectName",
  "wsSignature",
  "qaSignature",
  "leSignature",
  "signedDate",
])

// What the form sends: never a system field or a signature.
async function save(actor: string, values: JsonObject, id?: string) {
  const current = id
    ? await getRecord({ ctx: { database, actor }, input: { recordId: id } })
    : undefined

  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D8.6",
      cycle: 1,
      values: Object.fromEntries(
        Object.entries(values).filter(([key]) => !systemKeys.has(key))
      ),
      expectedUpdatedAt: current?.updatedAt,
    },
  })
}

// A notice the WS filled in and signed, ready to submit.
async function signedDraft(values: JsonObject = filled) {
  const draft = await save(ws, values)

  await signField({
    ctx: { database, actor: ws },
    input: { recordId: draft.id, fieldKey: "wsSignature" },
  })

  return draft
}

const lockTravelers = () =>
  database.pool.query(
    "UPDATE tool_records SET state = 'locked', locked_at = now() - interval '1 hour' WHERE project_id = $1 AND tool_id = 'D8.4'",
    [projectId]
  )

// The QA Officer marks their rework row.
async function qaMarks(id: string, status: string) {
  const current = await getRecord({
    ctx: { database, actor: qa },
    input: { recordId: id },
  })

  return save(
    qa,
    { ...current.payload, qaChecks: marked(qaChecks, status) },
    id
  )
}

const kinds = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (each) => each.kind
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  ws = await addPerson("Kwame Boateng", ["WS"])
  qa = await addPerson("Kojo Asante", ["QA"])
  le = await addPerson("Efua Mensah", ["LE"])
  pm = await addPerson("Ama Owusu", ["PM"])
  client = await addPerson("Yaw Darko", ["Client"])
  await addRecord("D7.7", "locked", {})
  await addRecord("D8.4", "draft", { batchName: BATCH })
  await addRecord("D8.4", "draft", { batchName: SECOND }, 2)
})

afterAll(async () => {
  await database.pool.end()
})

describe("D8.6 Fabrication Completion Notice", () => {
  it("opens with Workbook 8: the WS writes it, the QA and LE approve, the Client reads", async () => {
    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).toContain("D8.6")
    expect(await can(database, ws, projectId, "D8.6", "write")).toBe(true)
    expect(await can(database, qa, projectId, "D8.6", "approve")).toBe(true)
    expect(await can(database, le, projectId, "D8.6", "approve")).toBe(true)
    expect(await can(database, client, projectId, "D8.6", "read")).toBe(true)
    expect(await can(database, client, projectId, "D8.6", "write")).toBe(false)
  })

  it("starts on the sheet's checklist and fills the Supervisor and project name", async () => {
    const draft = await save(ws, filled)

    expect(tableRows.parse(draft.payload.supervisorChecks)).toEqual([
      expect.objectContaining({
        task: "Are all D8.4 Fabrication Travelers signed off and collected?",
        assignee: "Supervisor",
      }),
      expect.objectContaining({ task: "Is the physical machine clean?" }),
      expect.objectContaining({
        task: "Have all unused raw materials been returned to the D7 Inventory Ledger?",
      }),
    ])
    expect(
      await completionValues(
        database,
        projectId,
        { id: draft.id, state: draft.state, payload: draft.payload },
        "Kwame Boateng"
      )
    ).toEqual({ supervisor: "Kwame Boateng", projectName: "Meat Slicer" })
  })

  it("refuses the travelers row Done while a D8.4 is open, naming each", async () => {
    const draft = await signedDraft()

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: draft.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "supervisorChecks",
        row: 0,
        message: `Batch ${BATCH} is not approved yet`,
      }),
      expect.objectContaining({
        message: `Batch ${SECOND} is not approved yet`,
      }),
    ])
  })

  it("is not submitted unsigned, with a row Pending or a start date past", async () => {
    await lockTravelers()

    const unsigned = await save(ws, filled)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "wsSignature" })])

    await save(
      ws,
      {
        ...filled,
        supervisorChecks: marked(supervisorChecks, "Done", "Pending"),
      },
      unsigned.id
    )
    await signField({
      ctx: { database, actor: ws },
      input: { recordId: unsigned.id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "supervisorChecks",
        message: "Mark every item Done before submitting",
      }),
    ])

    // A change after signing takes the signature off, so the WS signs again.
    await save(ws, { ...filled, targetDate: "2020-01-01" }, unsigned.id)
    await signField({
      ctx: { database, actor: ws },
      input: { recordId: unsigned.id, fieldKey: "wsSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ws },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "targetDate",
        message: "The testing start date cannot be before today",
      }),
    ])
  })

  it("has the QA sign with no batch held, then the LE, which locks it and tells the PM and WS", async () => {
    await lockTravelers()
    await addRecord(
      "D8.5",
      "locked",
      { batchName: BATCH, cleared: "No" },
      1,
      120
    )

    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, 'WS') ON CONFLICT DO NOTHING",
      [ws]
    )
    await addWorkCell(database, ws, {
      name: "Heavy Welding Bay 1",
      status: "in_use",
      projectId,
    })

    const draft = await signedDraft()

    const sent = await submitRecord({
      ctx: { database, actor: ws },
      input: { recordId: draft.id },
    })

    expect(sent.state).toBe("submitted")
    expect(await kinds(qa)).toEqual(["signature_needed"])

    // The LE waits for the QA.
    await expect(
      signField({
        ctx: { database, actor: le },
        input: { recordId: draft.id, fieldKey: "leSignature" },
      })
    ).rejects.toThrow()

    await qaMarks(draft.id, "Pending")

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: draft.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "qaChecks",
        message: "Mark the rework item Done before signing",
      }),
    ])

    await qaMarks(draft.id, "Done")

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: draft.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "qaChecks",
        message: `Batch ${BATCH} is held by its latest D8.5`,
      }),
    ])

    // A later inspection clears the batch.
    await addRecord(
      "D8.5",
      "locked",
      { batchName: BATCH, cleared: "Yes" },
      2,
      10
    )

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: draft.id, fieldKey: "qaSignature" },
    })

    expect(await kinds(le)).toEqual(["signature_needed"])

    // Signed, the QA's row reads as set.
    await expect(qaMarks(draft.id, "Pending")).rejects.toThrow(
      "The review is already signed"
    )

    // An inspection locked since then that holds the batch stops the LE.
    await addRecord("D8.5", "locked", { batchName: BATCH, cleared: "No" }, 3, 5)

    expect(
      await refusal(
        signField({
          ctx: { database, actor: le },
          input: { recordId: draft.id, fieldKey: "leSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        message: `Batch ${BATCH} is held by its latest D8.5`,
      }),
    ])

    await addRecord(
      "D8.5",
      "locked",
      { batchName: BATCH, cleared: "Yes" },
      4,
      1
    )

    const locked = await signField({
      ctx: { database, actor: le },
      input: { recordId: draft.id, fieldKey: "leSignature" },
    })

    expect(locked.state).toBe("locked")

    for (const person of [pm, ws]) {
      const notices = await listNotifications(database, person, {
        unreadOnly: true,
      })

      expect(notices).toContainEqual(
        expect.objectContaining({
          kind: "lock_announced",
          text: expect.stringContaining("Testing Bay 2"),
        })
      )
    }

    // The project leaves fabrication: its machine goes Idle.
    expect(await workCellList(database)).toEqual([
      expect.objectContaining({
        name: "Heavy Welding Bay 1",
        status: "idle",
        projectId: null,
      }),
    ])

    expect(
      (
        await completionValues(database, projectId, {
          id: locked.id,
          state: locked.state,
          payload: locked.payload,
        })
      ).signedDate
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
