import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { toolStatus } from "@imhogen/engine/workflow/workflow"
import { asBuiltStart } from "@/server/records/as-built-modification"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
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

let ae: string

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

const today = new Date().toISOString().slice(0, 10)

async function submitD101(answers: {
  modelUpdated: string
  drawingsExported: string
  bomUpdated: string
}) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D10.1'",
    [projectId]
  )

  const existing =
    rows[0] &&
    (await getRecord({
      ctx: { database, actor: ae },
      input: { recordId: rows[0].id },
    }))

  const saved = await saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "D10.1",
      cycle: 1,
      values: {
        executingCadEngineer: "Fiifi Acquah",
        dateOfReview: today,
        modifications: [
          {
            component: "Hopper Lip Guard",
            originalSpec: "2 mm Mild Steel Sheet",
            actualModification: "Drilled out to M10 Clearance",
          },
        ],
        modelUpdated: answers.modelUpdated,
        drawingsExported: answers.drawingsExported,
        bomUpdated: answers.bomUpdated,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })

  return submitRecord({
    ctx: { database, actor: ae },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  ae = await addPerson("Fiifi Acquah", ["AE"])
  le = await addPerson("Kojo Mensah", ["LE"])

  // D9.8 locked: Workbook 10 opens.
  for (const tool of [
    "D7.7",
    "D8.6",
    "D9.1",
    "D9.2",
    "D9.3",
    "D9.4",
    "D9.7",
    "D9.8",
  ]) {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', '{}', now())",
      [projectId, tool]
    )
  }

  // A locked D6.5.2 with a part the log can pick.
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D6.5.2', 1, 'locked', $2, now())",
    [
      projectId,
      JSON.stringify({
        items: [
          {
            itemId: "1.0",
            hierarchyLevel: "Level 1",
            categoryType: "Sub-Assembly",
            level1: "Hopper Assembly",
            partNumber: "RD-MT-001",
            description: "Hopper Lip Guard",
            material: "2 mm Mild Steel Sheet",
          },
        ],
      }),
    ]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D10.1 As-Built Modification Record", () => {
  it("opens after D9.8 locks and starts on the project's AE", async () => {
    expect(await toolStatus(database, projectId, "D10.1")).toMatchObject({
      missing: [],
    })

    expect(await asBuiltStart(database, projectId)).toEqual({
      executingCadEngineer: "Fiifi Acquah",
    })
  })

  it("refuses submit while any 3.0 answer is No", async () => {
    expect(
      await refusal(
        submitD101({
          modelUpdated: "No",
          drawingsExported: "No",
          bomUpdated: "No",
        })
      )
    ).toEqual(
      expect.arrayContaining([
        {
          field: "modelUpdated",
          message:
            "Confirm the Master 3D Assembly has been updated before submitting",
        },
        {
          field: "drawingsExported",
          message:
            'Confirm the 2D Manufacturing Drawings have been re-exported as "Rev-As-Built" before submitting',
        },
        {
          field: "bomUpdated",
          message:
            "Confirm the Bill of Materials quantities have been updated before submitting",
        },
      ])
    )
  })

  it("goes to the LE, who can send back or sign to lock and open D10.2", async () => {
    const submitted = await submitD101({
      modelUpdated: "Yes",
      drawingsExported: "Yes",
      bomUpdated: "Yes",
    })

    expect(submitted.state).toBe("submitted")
    expect(
      (await listNotifications(database, le, { unreadOnly: true })).map(
        (each) => each.kind
      )
    ).toContain("signature_needed")

    const sentBack = await sendBackRecord({
      ctx: { database, actor: le },
      input: { recordId: submitted.id, reason: "Add the bracket change" },
    })

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord({
      ctx: { database, actor: ae },
      input: { recordId: sentBack.id },
    })

    const locked = await signField({
      ctx: { database, actor: le },
      input: { recordId: resubmitted.id, fieldKey: "leSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D10.1", locked)
    ).toMatchObject({ signedDate: today })
  })
})
