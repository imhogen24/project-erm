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
} from "@/server/records/records"
import { ValidationError } from "@/server/records/validate"
import { tools } from "@/server/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@/server/workflow/workflow"

import { liveColumnOptionsOf } from "@/server/records/options-from"
import { serialOf } from "@/lib/fixed-rows"

import { lifePhases } from "./catk1-2"
import { catk15, constraintContexts } from "./catk1-5"
import { catk16 } from "./catk1-6"
import { catk17 } from "./catk1-7"
import { catk21 } from "./catk2-1"
import { catk22 } from "./catk2-2"

const database = createTestDatabase()

tools.registerTool(catk15)

// CATK1.6, which Workbook 5's map names after it.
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
  wb05: ["CATK1.1", "CATK1.2", "CATK1.3", "CATK1.4"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so CATK1.5 waits for CATK1.4.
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

// Everything before CATK1.5, with CATK1.3 locked on requirements for the ten
// phases, Recycling and Assembly a second time, and CATK1.4 locked unless
// `withSystemRequirements` is false.
async function unblocked(withSystemRequirements = true) {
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

  await addRecord("CATK1.1")
  await addRecord("CATK1.2", {
    lifePhaseAnalysis: [...lifePhases, "Recycling"].map((lifePhase) => ({
      lifePhase,
    })),
  })
  await addRecord("CATK1.3", {
    requirements: [...lifePhases, "Recycling", "Assembly"].map((lifePhase) => ({
      lifePhase,
    })),
  })

  if (withSystemRequirements) {
    await addRecord("CATK1.4")
  }
}

async function openRequirements() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "CATK1.5"
  )
}

function table(key: string) {
  const field = catk15.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

const fixed = constraintContexts.flatMap(([category, subContexts]) =>
  subContexts.map((subContext) => ({ category, subContext }))
)

// A row of the requirements table as the LE writes it.
type Requirement = {
  category: string
  subContext: string
  statement: string
  tolerance: string
  source?: string
  propertyClass?: string
  lifePhase?: string
  priority?: string
}

// Every fixed row filled in, traced to Assembly.
function ready() {
  return {
    requirements: fixed.map((row): Requirement => ({
      ...row,
      statement: "The mill shall run on the local grid",
      tolerance: "220–240 V AC, 50 Hz",
      source: "Ghana regulatory framework",
      propertyClass: "Environmental",
      lifePhase: "Assembly",
      priority: "F",
    })),
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft(database, le, {
    projectId,
    toolId: "CATK1.5",
    cycle: 1,
    values,
  })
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

  transport = createFakeTransport()
  projectId = await addProject()
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("CATK1.5 environmental and regulatory requirements", () => {
  it("opens on Tier 1 once CATK1.4 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openRequirements()).toEqual([])

    await addRecord("CATK1.4")

    expect(await openRequirements()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openRequirements()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, and the client, PM, AE, QA and CR read it", async () => {
    expect(await can(database, le, projectId, "CATK1.5", "write")).toBe(true)
    expect(await can(database, he, projectId, "CATK1.5", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "CATK1.5", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "CATK1.5", "write")).toBe(
        false
      )
    }

    const fo = await addPerson("Kofi Mensah", ["FO"])

    expect(await can(database, fo, projectId, "CATK1.5", "read")).toBe(false)
  })

  it("starts on the 11 category and sub-context rows, numbered ER-001 to ER-011", () => {
    const requirements = table("requirements")
    const id = requirements.columns[0]!

    expect(requirements.fixedRows).toHaveLength(11)
    expect(requirements.fixedRows?.[0]).toEqual({
      category: "Environmental",
      subContext: "Physical Environment",
    })
    expect(requirements.fixedRows?.[8]).toEqual({
      category: "Social",
      subContext: "Cultural Acceptance",
    })
    expect(requirements.fixedRows?.[10]).toEqual({
      category: "Supply Chain",
      subContext: "Material Availability",
    })
    expect(serialOf(id.numbered, 0)).toBe("ER-001")
    expect(serialOf(id.numbered, 10)).toBe("ER-011")
    expect(serialOf(id.numbered, 11)).toBe("ER-012")
  })

  it("offers CATK1.3's life phases once each", async () => {
    await unblocked()

    const live = await liveColumnOptionsOf(database, projectId, "CATK1.5")

    expect(live.get("requirements")?.get("lifePhase")).toEqual([
      ...lifePhases,
      "Recycling",
    ])
  })

  it("shows the sheet's guides and control checkpoints, read only, the class guide beside the category guide", () => {
    expect(
      table("categoryGuide").fixedRows?.map((row) => row.category)
    ).toEqual([
      "Environmental",
      "Regulatory",
      "Legal",
      "Social",
      "Economic",
      "Supply Chain",
    ])
    expect(table("classGuide").beside).toBe(true)
    expect(
      table("classGuide").fixedRows?.map((row) => row.propertyClass)
    ).toEqual([
      "Environmental",
      "Safety",
      "Political",
      "Cultural",
      "Economic",
      "Manufacturability",
      "Reliability",
    ])

    const checkpoints = table("controlCheckpoints")

    expect(checkpoints.readOnly).toBe(true)
    expect(checkpoints.fixedRows?.map((row) => row.controlPoint)).toEqual([
      "Completeness",
      "Accuracy",
      "Traceability",
      "Compliance",
      "Approval",
    ])
  })

  it("previews the project's D1.8 and D1.13", () => {
    expect(
      catk15.fields.flatMap((each) =>
        each.type === "pdfPreview" ? [each.source] : []
      )
    ).toEqual([{ tool: "D1.8" }, { tool: "D1.13" }])
  })
})

describe("submitting and approving", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("refuses to change a fixed row's category or sub-context", async () => {
    const values = ready()

    values.requirements[0]!.subContext = "Rainfall"

    expect((await refusal(draft(values))).map((each) => each.row)).toContain(0)
  })

  it("passes a row written as N/A without its source and dropdowns", async () => {
    const values = ready()

    values.requirements[2] = {
      ...fixed[2]!,
      statement: " n/a ",
      tolerance: "N/A",
    }

    const submitted = await submitRecord(
      database,
      le,
      (await draft(values)).id,
      transport
    )

    expect(submitted.state).toBe("submitted")
  })

  it("refuses any other row with an empty cell, naming the row and column", async () => {
    const values = ready()

    values.requirements[1]!.source = ""
    delete values.requirements[6]!.priority

    const said = await refusal(
      submitRecord(database, le, (await draft(values)).id, transport)
    )

    expect(said.map(({ row, column }) => [row, column])).toEqual([
      [1, "source"],
      [6, "priority"],
    ])
  })

  it("takes a row the LE adds, with its category picked and sub-context typed", async () => {
    const values = ready()

    values.requirements.push({
      ...values.requirements[4]!,
      category: "Regulatory",
      subContext: "Food Safety",
    })

    const submitted = await submitRecord(
      database,
      le,
      (await draft(values)).id,
      transport
    )

    expect(submitted.state).toBe("submitted")
  })

  it("refuses a life phase that is not on CATK1.3", async () => {
    const values = ready()

    values.requirements[0]!.lifePhase = "Resale"

    const said = await refusal(
      submitRecord(database, le, (await draft(values)).id, transport)
    )

    expect(said.map((each) => each.message)).toEqual([
      "Resale is not one of the options",
    ])
  })

  it("tells the HE on submit, and locks once the HE approves", async () => {
    const submitted = await submitRecord(
      database,
      le,
      (await draft()).id,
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
      "Name the standard behind ER-006",
      transport
    )

    expect(back.state).toBe("draft")
  })
})
