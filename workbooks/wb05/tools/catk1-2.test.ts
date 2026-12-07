import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@/server/notifications/notifications"
import { can } from "@/server/permissions/permissions"
import {
  approveRecord,
  saveDraft,
  sendBackRecord,
  submitRecord,
  type ToolRecord,
} from "@/server/records/records"
import { ValidationError } from "@/server/records/validate"
import { tools } from "@/server/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@/server/workflow/workflow"

import { catk12, lifePhases } from "./catk1-2"
import { catk13 } from "./catk1-3"
import { catk14 } from "./catk1-4"
import { catk15 } from "./catk1-5"
import { catk16 } from "./catk1-6"
import { catk17 } from "./catk1-7"
import { catk21 } from "./catk2-1"
import { catk22 } from "./catk2-2"

const database = createTestDatabase()

tools.registerTool(catk12)

// CATK1.3 to CATK1.6, which Workbook 5's map names after it.
tools.registerTool(catk13)

tools.registerTool(catk14)

tools.registerTool(catk15)

tools.registerTool(catk16)

// CATK1.7, which Workbook 5's map names after it.
tools.registerTool(catk17)

// CATK2.1 and CATK2.2, which Workbook 5's map names after CATK1.7 and
// CATK2.1.
tools.registerTool(catk21)

tools.registerTool(catk22)

const before = {
  wb01: ["D1.14", "D1.15", "T3.D1.15a", "D1.16"],
  wb02: ["D2.1", "D2.2", "D2.6", "D2.12", "D2.14"],
  wb03: ["D3.10"],
  wb04: ["D4.8"],
  wb05: ["CATK1.1"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so CATK1.2 waits for CATK1.1.
loadUnorderedWorkflow({
  wb01: before.wb01,
  wb02: before.wb02,
  wb03: before.wb03,
  wb04: before.wb04,
})

let projectId: string

let le: string

let he: string

let transport: FakeTransport

async function addProject(track = "Tier_1") {
  const requestId = `${track}-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ($1, $2, $3) RETURNING id",
    ["Rice Mill", requestId, track]
  )

  return rows[0]!.id
}

// A person holding `held` on the project and, but for Client, as company
// roles.
async function addPerson(name: string, held: Role[]) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replace(" ", ".")}@imhogen.test`]
  )

  for (const role of held) {
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
      [rows[0]!.id, projectId, role]
    )

    if (role === "Client") {
      continue
    }

    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function addRecord(toolId: string, payload: JsonObject = {}) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, 1, 'locked', $3, $4, $4)",
    [projectId, toolId, payload, "2027-01-06T09:00:00Z"]
  )
}

// Everything before CATK1.2, with CATK1.1 locked unless `withBrief` is
// false.
async function unblocked(withBrief = true) {
  for (const toolId of [
    "D1.14",
    "D1.15",
    "D1.16",
    "D2.1",
    "D2.2",
    "D2.6",
    "D2.12",
    "D2.14",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("D4.8")

  if (withBrief) {
    await addRecord("CATK1.1")
  }
}

async function openAnalysis() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "CATK1.2"
  )
}

function table(key: string) {
  const field = catk12.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

// Every phase filled in, on both tables, with `added` after the ten.
function ready(added: string[] = []) {
  const phases = [...lifePhases, ...added]

  return {
    lifePhaseAnalysis: phases.map((lifePhase) => ({
      lifePhase,
      activityDescription: "What happens",
      systemInteraction: "How the mill is used",
      conditions: "Dusty, 35 °C",
      inputs: "Paddy",
      outputs: "Rice",
      risks: "Stones in the rice",
    })),
    interactionAnalysis: phases.map((lifePhase) => ({
      lifePhase,
      humanInteraction: "The operator feeds it",
      technicalInteraction: "The huller drives the polisher",
      environmentalInteraction: "Husk dust",
      informationFlow: "Daily tonnage log",
      managementInteraction: "Weekly check",
    })),
  }
}

async function draft(values = ready(), earlier?: ToolRecord) {
  return saveDraft(database, le, {
    projectId,
    toolId: "CATK1.2",
    cycle: 1,
    values,
    ...(earlier && { expectedUpdatedAt: earlier.updatedAt }),
  })
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors.map((each) => each.message)
    }

    throw error
  }

  throw new Error("Expected a refusal")
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  transport = createFakeTransport()
  projectId = await addProject()
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("CATK1.2 life phase analysis", () => {
  it("opens on Tier 1 once CATK1.1 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openAnalysis()).toEqual([])

    await addRecord("CATK1.1")

    expect(await openAnalysis()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openAnalysis()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, and the client, PM, AE, QA and CR read it", async () => {
    expect(await can(database, le, projectId, "CATK1.2", "write")).toBe(true)
    expect(await can(database, he, projectId, "CATK1.2", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "CATK1.2", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "CATK1.2", "write")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "CATK1.2", "approve")).toBe(
        false
      )
    }

    const fo = await addPerson("Kofi Mensah", ["FO"])

    expect(await can(database, fo, projectId, "CATK1.2", "read")).toBe(false)
  })

  it("starts both tables on the same ten life phases, with every cell but Notes required", () => {
    expect(lifePhases).toHaveLength(10)

    for (const key of ["lifePhaseAnalysis", "interactionAnalysis"]) {
      const phases = table(key)

      expect(phases.lockedRows).toEqual(lifePhases)
      expect(
        phases.columns
          .filter((column) => !column.required)
          .map((column) => column.key)
      ).toEqual(key === "lifePhaseAnalysis" ? ["notes"] : [])
    }
  })

  it("shows the sheet's four control checkpoints, read only", () => {
    const checkpoints = table("controlCheckpoints")

    expect(checkpoints.readOnly).toBe(true)
    expect(checkpoints.fixedRows?.map((row) => row.controlPoint)).toEqual([
      "Completeness",
      "Clarity",
      "Depth",
      "Approval",
    ])
    expect(checkpoints.fixedRows?.[3]).toEqual({
      controlPoint: "Approval",
      requirement: "Must be reviewed before CATK1.3",
      responsible: "Program Lead",
    })
  })

  it("previews the project's D1.8 and D1.13", () => {
    expect(
      catk12.fields.flatMap((each) =>
        each.type === "pdfPreview" ? [each.source] : []
      )
    ).toEqual([{ tool: "D1.8" }, { tool: "D1.13" }])
  })
})

describe("submitting and approving", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("refuses a submit with an empty cell other than Notes", async () => {
    const values = ready(["Recycling"])

    values.lifePhaseAnalysis[2]!.risks = ""
    values.lifePhaseAnalysis[10]!.inputs = ""

    const said = await refusal(
      submitRecord(database, le, (await draft(values)).id, transport)
    )

    expect(said.length).toBeGreaterThanOrEqual(2)
  })

  it("refuses a submit that drops one of the ten phases", async () => {
    const values = ready()

    await expect(
      draft({
        ...values,
        interactionAnalysis: values.interactionAnalysis.slice(1),
      })
    ).rejects.toThrow()
  })

  it("tells the HE on submit, and locks once the HE approves", async () => {
    const submitted = await submitRecord(
      database,
      le,
      (await draft(ready(["Recycling"]))).id,
      transport
    )

    expect(submitted.state).toBe("submitted")
    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)

    const approved = await approveRecord(database, he, submitted.id, transport)

    expect(approved.state).toBe("locked")
  })

  it("lets the HE send it back instead", async () => {
    const submitted = await submitRecord(
      database,
      le,
      (await draft()).id,
      transport
    )

    const back = await sendBackRecord(
      database,
      he,
      submitted.id,
      "Say how the husk is disposed of",
      transport
    )

    expect(back.state).toBe("draft")
  })
})
