import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { lessonsStart } from "@/server/documentation/lessons-learned"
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

let he: string

let pm: string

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

const asset = (partNumber: string, saved = "Yes") => ({
  component: "Heavy Duty Conveyor Roller",
  reason: "Standard bearing fit",
  partNumber,
  saved,
})

async function submitD105(values: JsonObject) {
  const { rows: found } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D10.5'",
    [projectId]
  )

  const existing =
    found[0] &&
    (await getRecord({
      ctx: { database, actor: pm },
      input: { recordId: found[0].id },
    }))

  const saved = await saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D10.5",
      cycle: 1,
      values: {
        leadEngineer: "Kojo Mensah",
        reviewDate: today,
        teamMembers: "Kojo Mensah, Yaw Darko",
        assets: [asset("IMHO-LIB-RLL-001")],
        failures: [
          {
            wentWrong: "Motor didn't fit the mounting bracket",
            rootCause: "The motor brand changed in D7 without a CAD update",
            improvement: "Feed D7 changes back to D5 before the PO",
          },
        ],
        transferred: "Yes",
        ...values,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })

  return submitRecord({
    ctx: { database, actor: pm },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  pm = await addPerson("Abena Boateng", ["PM"])
  await addPerson("Kojo Mensah", ["LE"])
  he = await addPerson("Yaw Darko", ["HE"])

  // D10.4 locked: D10.5 opens.
  await lockUpTo(projectId, [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
    "D10.4",
  ])
})

afterAll(async () => {
  await database.pool.end()
})

describe("D10.5 R&D Lessons Learned Log", () => {
  it("opens after D10.4 locks, starting on the project's LE", async () => {
    expect(await toolStatus(database, projectId, "D10.5")).toMatchObject({
      missing: [],
    })
    expect(await lessonsStart(database, projectId)).toEqual({
      leadEngineer: "Kojo Mensah",
    })
  })

  it("refuses submit while an asset isn't in the library, 4.0 is No, or a part number repeats", async () => {
    expect(
      await refusal(
        submitD105({
          assets: [asset("IMHO-LIB-RLL-001"), asset("IMHO-LIB-PNL-004", "No")],
          transferred: "No",
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: "Every asset must be saved to the library: Asset 2.2",
        }),
        {
          field: "transferred",
          message:
            "Answer Yes once the assets are in the Standard Parts Library",
        },
      ])
    )
    expect(
      await refusal(
        submitD105({
          assets: [asset("IMHO-LIB-RLL-001"), asset("IMHO-LIB-RLL-001")],
        })
      )
    ).toEqual([
      expect.objectContaining({ row: 0, column: "partNumber" }),
      expect.objectContaining({ row: 1, column: "partNumber" }),
    ])
  })

  it("refuses submit with nobody present", async () => {
    expect(await refusal(submitD105({ teamMembers: "" }))).toEqual([
      expect.objectContaining({ field: "teamMembers" }),
    ])
  })

  it("takes empty tables, goes to the HE, and the HE's signature locks it", async () => {
    const submitted = await submitD105({ assets: [], failures: [] })

    expect(
      (await listNotifications(database, he, { unreadOnly: true })).length
    ).toBeGreaterThan(0)

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(locked.payload.teamMembers).toBe("Kojo Mensah, Yaw Darko")
    expect(
      await systemValuesOf(database, projectId, "D10.5", locked)
    ).toMatchObject({ projectName: "Meat Slicer", signedDate: today })
  })
})
