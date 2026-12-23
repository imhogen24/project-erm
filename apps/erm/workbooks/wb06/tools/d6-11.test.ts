import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { ACCEPT, REQUEST_REVISIONS } from "@/lib/acceptance-form"
import { DONE, PENDING, closingTasks } from "@/lib/phase-closure"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { phaseClosureValues } from "@/server/review/phase-closure"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d611 } from "./d6-11"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let pm: string

// The tools of one review round, D6.1 to D6.9; D6.10 is added on its own.
const roundTools = [
  "D6.1",
  "D6.2",
  "D6.3",
  "D6.4",
  "D6.5",
  "D6.6",
  "D6.7",
  "D6.8",
  "D6.9",
]

async function addProject(track = "Tier_1") {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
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

    if (role === "Client") continue

    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function addRecord(toolId: string, payload: JsonObject = {}, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5)",
    [projectId, toolId, cycle, payload, "2027-01-06T09:00:00Z"]
  )
}

// Workbook 6 up to the round's D6.9, locked, before any round when `cycle`
// is above 1 too.
async function round(cycle: number) {
  if (cycle === 1) {
    for (const toolId of [
      "P6.2",
      "D6.5.1",
      "D6.5.2a",
      "D6.5.2",
      "D6.5.3",
      "D6.5.4",
    ]) {
      await addRecord(toolId)
    }
  }

  for (const toolId of roundTools) {
    await addRecord(toolId, {}, cycle)
  }
}

async function decided(cycle: number, decision: string) {
  await addRecord("D6.10", { decision }, cycle)
}

async function open() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "D6.11"
  )
}

const allDone = closingTasks.map((row) => ({ ...row, status: DONE }))

const complete: JsonObject = {
  tasks: allDone,
  fabricationStart: "2027-06-01",
  shopFloorBudget: 85000,
  handedOver: "Yes",
  phaseClosed: "Yes",
}

async function signed(values: JsonObject) {
  const record = await saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D6.11",
      cycle: 1,
      values,
    },
  })

  await signField({
    ctx: { database, actor: pm },
    input: { recordId: record.id, fieldKey: "pmSignature" },
  })

  return record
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

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  projectId = await addProject()
  pm = await addPerson("Ama Owusu", ["PM"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.11 project phase closure notice", () => {
  it("opens once, after the round the client accepted, in the Client feedback folder", async () => {
    await round(1)

    expect(await open()).toEqual([])

    await decided(1, REQUEST_REVISIONS)

    expect(await open()).toEqual([])

    await round(2)

    expect(await open()).toEqual([])

    await decided(2, ACCEPT)

    expect(await open()).toEqual([{ toolId: "D6.11", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.11")).toMatchObject({
      folder: "client-feedback",
    })
    expect(
      wb06.tools.find((rule) => rule.tool === "D6.11")?.repeats
    ).toBeUndefined()
  })

  it("never opens on Tier 3", async () => {
    projectId = await addProject("Tier_3")
    await round(1)
    await decided(1, ACCEPT)

    expect(await open()).toEqual([])
  })

  it("lets the PM write it; the LE, AE, LD and CR read it; the client and OM never see it", async () => {
    expect(await can(database, pm, projectId, "D6.11", "write")).toBe(true)

    for (const role of ["LE", "AE", "LD", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.11", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.11", "write")).toBe(
        false
      )
    }

    for (const role of ["Client", "OM"] as const) {
      const outsider = await addPerson(`Outsider ${role}`, [role])

      expect(await can(database, outsider, projectId, "D6.11", "read")).toBe(
        false
      )
    }
  })

  it("starts the three closing tasks Pending", () => {
    const table = d611.fields.find((field) => field.key === "tasks")

    expect(table).toMatchObject({
      fixedRows: closingTasks,
      columns: expect.arrayContaining([
        expect.objectContaining({ key: "status", startsAs: PENDING }),
      ]),
    })
  })

  it("refuses Submit while a task is Pending, naming it, or an answer is No", async () => {
    await round(1)
    await decided(1, ACCEPT)

    const pending = await signed({
      ...complete,
      tasks: allDone.map((row, index) =>
        index === 1 ? { ...row, status: PENDING } : row
      ),
      handedOver: "No",
      phaseClosed: "No",
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: pending.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "tasks",
          message: expect.stringContaining("Mark every task Done"),
        }),
        expect.objectContaining({ field: "handedOver" }),
        expect.objectContaining({ field: "phaseClosed" }),
      ])
    )
  })

  it("refuses Submit unsigned, or with a closing task removed", async () => {
    await round(1)
    await decided(1, ACCEPT)

    const unsigned = await saveDraft({
      ctx: { database, actor: pm },
      input: {
        projectId,
        toolId: "D6.11",
        cycle: 1,
        values: complete,
      },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: unsigned.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "pmSignature" })])

    expect(
      await refusal(
        saveDraft({
          ctx: { database, actor: pm },
          input: {
            projectId,
            toolId: "D6.11",
            cycle: 1,
            values: { ...complete, tasks: allDone.slice(1) },
            expectedUpdatedAt: unsigned.updatedAt,
          },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "tasks",
        message: expect.stringContaining("fixed rows"),
      }),
    ])
  })

  it("keeps the PM who closed the phase once locked", async () => {
    await round(1)
    await decided(1, ACCEPT)

    const locked = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: (await signed(complete)).id },
    })

    await database.pool.query(
      "DELETE FROM person_project_roles WHERE person_id = $1",
      [pm]
    )
    await addPerson("Yaa Boateng", ["PM"])

    expect(
      await phaseClosureValues(database, projectId, locked.payload)
    ).toMatchObject({ projectManager: "Ama Owusu" })
    expect(await phaseClosureValues(database, projectId, {})).toMatchObject({
      projectManager: "Yaa Boateng",
    })
  })

  it("locks once signed with every task Done, closing the workbook and telling the team", async () => {
    await round(1)
    await decided(1, ACCEPT)

    const engineer = await addPerson("Kojo Lead", ["LE"])
    const record = await signed(complete)

    const locked = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
    expect(
      (await availableTools(database, projectId)).filter((each) =>
        each.toolId.startsWith("D6.")
      )
    ).toEqual([])

    const texts = (await listNotifications(database, engineer)).map(
      (each) => each.text
    )

    expect(texts.join("\n")).toContain("Workbook 6 is closed")

    const values = await phaseClosureValues(database, projectId, locked.payload)

    expect(values).toMatchObject({
      projectManager: "Ama Owusu",
      projectName: "Meat Slicer",
    })
    expect(values.closureDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(values.signedDate).toBe(values.closureDate)
  })

  it("prints every section in the PDF", () => {
    const titles = sectionsOf(d611, complete).map((section) => section.title)

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Closure metadata",
        "2.0 Phase completion checklist",
        "3.0 Fabrication handover directive",
        "4.0 Final authorization",
      ])
    )
  })
})
