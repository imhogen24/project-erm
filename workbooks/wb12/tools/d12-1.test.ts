import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { listNotifications } from "@/server/notifications/notifications"
import { toolStatus } from "@/server/workflow/workflow"
import { operatorTrainingStart } from "@/server/training/operator-training"
import {
  saveDraft,
  sendBackRecord,
  signField,
  submitRecord,
} from "@/server/records/records"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@/server/records/validate"
import { tools } from "@/server/tools/registry"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let lfe: string

let pm: string

async function addProject() {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Cassava Line', $1, 'Tier_1') RETURNING id",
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

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  lfe = await addPerson("Ama Boateng", ["LFE"])
  pm = await addPerson("Kofi Mensah", ["PM"])

  // D11.1 locked: delivery address is the start value for client site.
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D11.1', 1, 'locked', $2, now())",
    [
      projectId,
      JSON.stringify({ deliveryAddress: "Kumasi Meat Market, Stall 14, Adum" }),
    ]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D12.1 Operator Training Syllabus & Schedule", () => {
  it("opens only when both D10.6 and D11.5 are locked", async () => {
    expect((await toolStatus(database, projectId, "D12.1")).missing).toContain(
      "D10.6 is not locked yet"
    )

    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D10.6', 1, 'locked', '{}', now())",
      [projectId]
    )

    expect((await toolStatus(database, projectId, "D12.1")).missing).toContain(
      "D11.5 is not locked yet"
    )

    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D11.5', 1, 'locked', '{}', now())",
      [projectId]
    )

    expect(await toolStatus(database, projectId, "D12.1")).toMatchObject({
      missing: [],
    })
  })

  it("starts on the project's LFE and D11.1 delivery address with four modules", async () => {
    expect(await operatorTrainingStart(database, projectId)).toMatchObject({
      leadTrainer: "Ama Boateng",
      clientSiteLocation: "Kumasi Meat Market, Stall 14, Adum",
    })

    const start = await operatorTrainingStart(database, projectId)
    expect(start.modules).toHaveLength(4)
    // SAFETY: start.modules is the fixed four-module array returned by operatorTrainingStart.
    expect((start.modules as { moduleName: string }[])[0]?.moduleName).toBe(
      "Safety & Hazards"
    )
  })

  it("refuses submit while client agreement is No", async () => {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D10.6', 1, 'locked', '{}', now()), ($1, 'D11.5', 1, 'locked', '{}', now())",
      [projectId]
    )

    const saved = await saveDraft(database, lfe, {
      projectId,
      toolId: "D12.1",
      cycle: 1,
      values: {
        leadTrainer: "Ama Boateng",
        scheduledDate: today,
        clientSiteLocation: "Kumasi Meat Market, Stall 14, Adum",
        targetAudience: "Machine Operators & Floor Managers",
        modules: [
          {
            moduleName: "Safety & Hazards",
            keyTopics:
              "E-Stops, Pinch Points, PPE Requirements, Lockout/Tagout.",
            estimatedDuration: "30 Mins",
            preparationRequired: "Ensure machine is powered off",
          },
          {
            moduleName: "Startup & Initialization",
            keyTopics:
              "Pre-start checks, Power-on sequence, Warm-up and safety interlock checks.",
            estimatedDuration: "20 Mins",
            preparationRequired: "None",
          },
          {
            moduleName: "Standard Operation",
            keyTopics:
              "Loading, Normal run cycle, Monitoring, Unloading and shutdown procedure.",
            estimatedDuration: "45 Mins",
            preparationRequired: "Raw material available",
          },
          {
            moduleName: "Basic Maintenance",
            keyTopics:
              "Daily cleaning, Lubrication points, Routine wear checks and reporting faults.",
            estimatedDuration: "25 Mins",
            preparationRequired: "Cleaning tools ready",
          },
        ],
        clientAgreed: "No",
      },
    })

    expect(await refusal(submitRecord(database, lfe, saved.id))).toEqual(
      expect.arrayContaining([
        {
          field: "clientAgreed",
          message: "Confirm the client has agreed to this syllabus",
        },
      ])
    )
  })

  it("goes to the PM, who can send back or sign to lock", async () => {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D10.6', 1, 'locked', '{}', now()), ($1, 'D11.5', 1, 'locked', '{}', now())",
      [projectId]
    )

    const saved = await saveDraft(database, lfe, {
      projectId,
      toolId: "D12.1",
      cycle: 1,
      values: {
        leadTrainer: "Ama Boateng",
        scheduledDate: today,
        clientSiteLocation: "Kumasi Meat Market, Stall 14, Adum",
        targetAudience: "Machine Operators & Floor Managers",
        modules: [
          {
            moduleName: "Safety & Hazards",
            keyTopics:
              "E-Stops, Pinch Points, PPE Requirements, Lockout/Tagout.",
            estimatedDuration: "30 Mins",
            preparationRequired: "Ensure machine is powered off",
          },
          {
            moduleName: "Startup & Initialization",
            keyTopics:
              "Pre-start checks, Power-on sequence, Warm-up and safety interlock checks.",
            estimatedDuration: "20 Mins",
            preparationRequired: "None",
          },
          {
            moduleName: "Standard Operation",
            keyTopics:
              "Loading, Normal run cycle, Monitoring, Unloading and shutdown procedure.",
            estimatedDuration: "45 Mins",
            preparationRequired: "Raw material available",
          },
          {
            moduleName: "Basic Maintenance",
            keyTopics:
              "Daily cleaning, Lubrication points, Routine wear checks and reporting faults.",
            estimatedDuration: "25 Mins",
            preparationRequired: "Cleaning tools ready",
          },
        ],
        clientAgreed: "Yes",
      },
    })

    const submitted = await submitRecord(database, lfe, saved.id)
    expect(submitted.state).toBe("submitted")
    expect(
      (await listNotifications(database, pm, { unreadOnly: true })).map(
        (each) => each.kind
      )
    ).toContain("signature_needed")

    const sentBack = await sendBackRecord(
      database,
      pm,
      submitted.id,
      "Confirm audience"
    )

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord(database, lfe, sentBack.id)
    const locked = await signField(database, pm, resubmitted.id, "pmSignature")

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D12.1", locked)
    ).toMatchObject({ signedDate: today, projectName: "Cassava Line" })
  })
})
