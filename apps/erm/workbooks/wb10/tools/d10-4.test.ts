import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { vaultChecks } from "@/lib/vault-lock"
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

let projectId: string

let le: string

let he: string

let cr: string

async function addProject(track: "Tier_1" | "Tier_3" = "Tier_1") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`, track]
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

async function lockUpTo(project: string, tools: string[]) {
  for (const tool of tools) {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', '{}', now())",
      [project, tool]
    )
  }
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

const rows = (status: (index: number) => string = () => "Pass") =>
  vaultChecks.map((row, index) => ({ ...row, status: status(index) }))

async function submitD104(values: JsonObject) {
  const saved = await saveDraft({
    ctx: { database, actor: cr },
    input: {
      projectId,
      toolId: "D10.4",
      cycle: 1,
      values: {
        itAdmin: "Ama Server",
        dateExecuted: today,
        checks: rows(),
        localCopiesDeleted: "Yes",
        vaultClosed: "Yes",
        ...values,
      },
    },
  })

  return submitRecord({
    ctx: { database, actor: cr },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  le = await addPerson("Kojo Mensah", ["LE"])
  he = await addPerson("Yaw Darko", ["HE"])
  cr = await addPerson("Esi Ofori", ["CR"])

  // An IT administrator, held company-wide only.
  const { rows: admin } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ('Ama Server', 'ama.server@imhogen.test') RETURNING id"
  )

  await database.pool.query(
    "INSERT INTO person_company_roles (person_id, role) VALUES ($1, 'IT/Admin')",
    [admin[0]!.id]
  )

  // D10.3 locked: D10.4 opens.
  await lockUpTo(projectId, [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
  ])
})

afterAll(async () => {
  await database.pool.end()
})

describe("D10.4 Digital Archiving & Vault Lock Record", () => {
  it("opens after D10.3 locks with the four checklist rows", async () => {
    expect(await toolStatus(database, projectId, "D10.4")).toMatchObject({
      missing: [],
    })
    expect(tools.getTool("D10.4")).toMatchObject({
      fields: expect.arrayContaining([
        expect.objectContaining({
          key: "checks",
          fixedRows: expect.arrayContaining([
            expect.objectContaining({ assignee: "Admin" }),
          ]),
        }),
      ]),
    })
  })

  it("refuses submit while a step failed, or 3.0 or 4.0 is No", async () => {
    expect(
      await refusal(
        submitD104({
          checks: rows((index) => (index === 1 ? "Fail" : "N/A")),
          localCopiesDeleted: "No",
          vaultClosed: "No",
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining("Released/Locked"),
        }),
        {
          field: "localCopiesDeleted",
          message: "Answer Yes once every local copy is deleted",
        },
        {
          field: "vaultClosed",
          message: "Answer Yes once the vault is closed and secured",
        },
      ])
    )
  })

  it("refuses submit while a step has no status", async () => {
    expect(
      await refusal(
        submitD104({
          checks: rows().map((row, index) =>
            index === 2 ? { task: row.task, assignee: row.assignee } : row
          ),
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "checks", row: 2, column: "status" }),
    ])
  })

  it("refuses a checklist missing one of its rows", async () => {
    expect(await refusal(submitD104({ checks: rows().slice(0, 1) }))).toEqual([
      expect.objectContaining({ field: "checks" }),
    ])
  })

  it("goes to the HE, whose signature locks it, locks the project's archive and tells the LE", async () => {
    const submitted = await submitD104({})

    expect(
      (await listNotifications(database, he, { unreadOnly: true })).length
    ).toBeGreaterThan(0)

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")

    const { rows: project } = await database.pool.query<{
      archive_locked_at: Date | null
    }>("SELECT archive_locked_at FROM projects WHERE id = $1", [projectId])

    expect(project[0]!.archive_locked_at).toBeInstanceOf(Date)
    expect(
      await systemValuesOf(database, projectId, "D10.4", locked)
    ).toMatchObject({ projectName: "Meat Slicer", signedDate: today })
    expect(
      (await listNotifications(database, le, { unreadOnly: true })).map(
        (each) => each.text
      )
    ).toEqual([expect.stringContaining("archived and read-only")])
  })
})
