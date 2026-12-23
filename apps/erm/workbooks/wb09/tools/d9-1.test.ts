import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { prepChecks } from "@/lib/qa-checklist"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  qaChecklistStart,
  qaChecklistValues,
} from "@/server/testing/qa-checklist"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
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

async function addRecord(toolId: string, state: string, payload: JsonObject) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, $3::text::record_state, $4, CASE WHEN $3::text = 'locked' THEN now() - interval '1 minute' END)",
    [projectId, toolId, state, payload]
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

// The five checks as the form sends them, each Pass unless given.
const marked = (...statuses: string[]) =>
  prepChecks.map((row, index) => ({
    ...row,
    status: statuses[index] ?? "Pass",
    notes: statuses[index] === "Fail" ? "Calipers out for calibration" : "",
  }))

const filled: JsonObject = {
  qaOfficer: "Kojo Asante",
  prepDate: "2027-07-05",
  unitLocation: "QA Staging Area",
  leadEngineer: "Efua Mensah",
  checks: marked(),
  latestRevisions: "Yes",
}

async function save(values: JsonObject, id?: string) {
  const current = id
    ? await getRecord({ ctx: { database, actor: qa }, input: { recordId: id } })
    : undefined

  return saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.1",
      cycle: 1,
      values,
      expectedUpdatedAt: current?.updatedAt,
    },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  qa = await addPerson("Kojo Asante", ["QA"])
  le = await addPerson("Efua Mensah", ["LE"])
  pm = await addPerson("Ama Owusu", ["PM"])
  ws = await addPerson("Kwame Boateng", ["WS"])
  await addRecord("D7.7", "locked", {})
  await addRecord("D8.6", "locked", { machineLocation: "Testing Bay 2" })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D9.1 QA Testing Checklist", () => {
  it("opens Workbook 9 once D8.6 locks: the QA writes it, the others read", async () => {
    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).toContain("D9.1")
    expect(await can(database, qa, projectId, "D9.1", "write")).toBe(true)
    expect(await can(database, le, projectId, "D9.1", "read")).toBe(true)
    expect(await can(database, le, projectId, "D9.1", "write")).toBe(false)
    expect(await can(database, ws, projectId, "D9.1", "read")).toBe(true)

    await database.pool.query(
      "UPDATE tool_records SET state = 'draft', locked_at = NULL WHERE tool_id = 'D8.6'"
    )

    expect(
      (await availableTools(database, projectId)).map((each) => each.toolId)
    ).not.toContain("D9.1")
  })

  it("starts on the QA, today, D8.6's location and the project's LE, and fills the project name", async () => {
    expect(
      await qaChecklistStart(
        database,
        projectId,
        "Kojo Asante",
        new Date("2027-07-05T09:00:00Z")
      )
    ).toEqual({
      qaOfficer: "Kojo Asante",
      prepDate: "2027-07-05",
      unitLocation: "Testing Bay 2",
      leadEngineer: "Efua Mensah",
    })

    const draft = await save(filled)

    expect(tableRows.parse(draft.payload.checks)).toEqual(
      prepChecks.map((row) => expect.objectContaining(row))
    )
    expect(await qaChecklistValues(database, projectId, draft.payload)).toEqual(
      { projectName: "Meat Slicer" }
    )
  })

  it("saves with a Fail row, but is not signed or submitted until every item passes and the documents are the latest", async () => {
    const draft = await save({
      ...filled,
      checks: marked("Pass", "Pass", "Fail"),
    })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: draft.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "checks",
        message: expect.stringContaining(
          "Every item must Pass before testing starts"
        ),
      }),
    ])
    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: qa },
          input: { recordId: draft.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "checks" }),
        expect.objectContaining({ field: "qaSignature" }),
      ])
    )

    await save({ ...filled, latestRevisions: "No" }, draft.id)

    expect(
      await refusal(
        signField({
          ctx: { database, actor: qa },
          input: { recordId: draft.id, fieldKey: "qaSignature" },
        })
      )
    ).toEqual([expect.objectContaining({ field: "latestRevisions" })])
  })

  it("is not saved with a check left out, nor written while D8.6 is open", async () => {
    expect(
      await refusal(save({ ...filled, checks: marked().slice(0, 1) }))
    ).toEqual([expect.objectContaining({ field: "checks" })])

    await database.pool.query(
      "UPDATE tool_records SET state = 'draft', locked_at = NULL WHERE tool_id = 'D8.6'"
    )

    await expect(save(filled)).rejects.toThrow(
      "D9.1 cannot be started: D8.6 is not locked yet"
    )
  })

  it("locks once signed and submitted, dated, and tells the PM and the LE", async () => {
    const draft = await save(filled)

    await signField({
      ctx: { database, actor: qa },
      input: { recordId: draft.id, fieldKey: "qaSignature" },
    })

    const locked = await submitRecord({
      ctx: { database, actor: qa },
      input: { recordId: draft.id },
    })

    expect(locked.state).toBe("locked")
    expect(
      await qaChecklistValues(database, projectId, locked.payload)
    ).toEqual({
      projectName: "Meat Slicer",
      signedDate: new Date().toISOString().slice(0, 10),
    })

    for (const person of [pm, le]) {
      expect(
        (await listNotifications(database, person, { unreadOnly: true })).map(
          (each) => each.text
        )
      ).toEqual([
        "QA Testing Checklist on Meat Slicer: The QA testing checklist is signed and testing has started. The unit is at QA Staging Area.",
      ])
    }
  })
})
