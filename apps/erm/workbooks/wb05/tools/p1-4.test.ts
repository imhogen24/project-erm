import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"

import { lifePhases } from "./p1-2"
import { p14, systemCategories } from "./p1-4"
import { p15 } from "./p1-5"
import { p16 } from "./p1-6"
import { p21 } from "./p2-1"
import { p22 } from "./p2-2"
import { p3a1 } from "./p3a-1"
import { p3a2 } from "./p3a-2"
import { p3a3 } from "./p3a-3"
import { p3b1 } from "./p3b-1"
import { p3b2 } from "./p3b-2"
import { p3b3 } from "./p3b-3"
import { p41a } from "./p4-1a"
import { p41b } from "./p4-1b"
import { p42a } from "./p4-2a"
import { p42b } from "./p4-2b"
import { p43 } from "./p4-3"
import { p44a } from "./p4-4a"
import { p44b } from "./p4-4b"
import { p45a } from "./p4-5a"
import { p45b } from "./p4-5b"
import { p5a1 } from "./p5a-1"
import { p5a2 } from "./p5a-2"
import { p5a3 } from "./p5a-3"
import { p5a4 } from "./p5a-4"
import { p5a5 } from "./p5a-5"
import { p5b1 } from "./p5b-1"
import { p5b2 } from "./p5b-2"
import { p61 } from "./p6-1"
import { p62 } from "./p6-2"

const database = createTestDatabase()

tools.registerTool(p14)

// P1.5 and P1.6, which Workbook 5's map names after it.
tools.registerTool(p15)

tools.registerTool(p16)

tools.registerTool(p21)

// P2.2, which Workbook 5's map names after it.
tools.registerTool(p22)

// P3a.1, P3a.2 and P3a.3, which Workbook 5's map names after P2.2,
// P3a.1 and P3a.2.
tools.registerTool(p3a1)

tools.registerTool(p3a2)

tools.registerTool(p3a3)

tools.registerTool(p3b1)

tools.registerTool(p3b2)

tools.registerTool(p3b3)

tools.registerTool(p41a)

tools.registerTool(p41b)

tools.registerTool(p42a)

tools.registerTool(p42b)

tools.registerTool(p43)

tools.registerTool(p44a)

tools.registerTool(p44b)

tools.registerTool(p45a)

tools.registerTool(p45b)

tools.registerTool(p5a1)

tools.registerTool(p5a2)

tools.registerTool(p5a3)

tools.registerTool(p5a4)

if (!tools.getTool(p5a5.id)) {
  tools.registerTool(p5a5)
}

if (!tools.getTool(p5b1.id)) {
  tools.registerTool(p5b1)
}

if (!tools.getTool(p5b2.id)) {
  tools.registerTool(p5b2)
}

if (!tools.getTool(p61.id)) {
  tools.registerTool(p61)
}

if (!tools.getTool(p62.id)) {
  tools.registerTool(p62)
}

const before = {
  wb01: ["D1.14", "D1.15", "T3.D1.15a", "D1.16"],
  wb02: ["D2.1", "D2.2", "D2.6", "D2.12", "D2.14"],
  wb03: ["D3.10"],
  wb04: ["D4.8"],
  wb05: ["P1.1", "P1.2", "P1.3"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so P1.4 waits for P1.3.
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

// Everything before P1.4, with P1.3 locked on requirements for the
// ten phases, Recycling and Assembly a second time, unless `withRequirements`
// is false.
async function unblocked(withRequirements = true) {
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

  await addRecord("P1.1")
  await addRecord("P1.2", {
    lifePhaseAnalysis: [...lifePhases, "Recycling"].map((lifePhase) => ({
      lifePhase,
    })),
  })

  if (withRequirements) {
    await addRequirements()
  }
}

async function addRequirements() {
  await addRecord("P1.3", {
    requirements: [...lifePhases, "Recycling", "Assembly"].map((lifePhase) => ({
      lifePhase,
    })),
  })
}

async function openRequirements() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P1.4"
  )
}

function table(key: string) {
  const field = p14.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

const fixed = systemCategories.flatMap(([systemElement, categories]) =>
  categories.map((category) => ({ systemElement, category }))
)

// A row of the requirements table as the LE writes it.
type Requirement = {
  systemElement: string
  category: string
  statement: string
  tolerance: string
  requirementType?: string
  propertyClass?: string
  lifePhase?: string
  priority?: string
}

// Every fixed row filled in, traced to Assembly.
function ready() {
  return {
    requirements: fixed.map((row): Requirement => ({
      ...row,
      statement: "The huller shall take 500 kg of paddy an hour",
      tolerance: "≥95% within ±2 mm",
      requirementType: "Functional & Performance",
      propertyClass: "Performance",
      lifePhase: "Assembly",
      priority: "F",
    })),
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P1.4",
      cycle: 1,
      values,
    },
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

describe("P1.4 system-based requirements", () => {
  it("opens on Tier 1 once P1.3 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openRequirements()).toEqual([])

    await addRequirements()

    expect(await openRequirements()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openRequirements()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, and the client, PM, AE, QA and CR read it", async () => {
    expect(await can(database, le, projectId, "P1.4", "write")).toBe(true)
    expect(await can(database, he, projectId, "P1.4", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P1.4", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P1.4", "write")).toBe(
        false
      )
    }

    const fo = await addPerson("Kofi Mensah", ["FO"])

    expect(await can(database, fo, projectId, "P1.4", "read")).toBe(false)
  })

  it("starts on the 17 system element and category rows, numbered SR-001 to SR-017", () => {
    const requirements = table("requirements")
    const id = requirements.columns[0]!

    expect(requirements.fixedRows).toHaveLength(17)
    expect(requirements.fixedRows?.[0]).toEqual({
      systemElement: "Input",
      category: "Material",
    })
    expect(requirements.fixedRows?.[16]).toEqual({
      systemElement: "Process/System",
      category: "External Context",
    })
    expect(serialOf(id.numbered, 0)).toBe("SR-001")
    expect(serialOf(id.numbered, 16)).toBe("SR-017")
    expect(serialOf(id.numbered, 17)).toBe("SR-018")
  })

  it("offers P1.3's life phases once each", async () => {
    await unblocked()

    const live = await liveColumnOptionsOf(database, projectId, "P1.4")

    expect(live.get("requirements")?.get("lifePhase")).toEqual([
      ...lifePhases,
      "Recycling",
    ])
  })

  it("shows the sheet's guides and control checkpoints, read only, the type guide beside the class guide", () => {
    expect(
      table("classGuide").fixedRows?.map((row) => row.propertyClass)
    ).toHaveLength(15)
    expect(table("typeGuide").beside).toBe(true)
    expect(table("typeGuide").fixedRows?.map((row) => row.type)).toEqual([
      "Actors",
      "Functional&Performance",
      "Physical&Engineering",
      "Human&Safety",
      "Production & Business",
      "External Context",
    ])

    const checkpoints = table("controlCheckpoints")

    expect(checkpoints.readOnly).toBe(true)
    expect(checkpoints.fixedRows?.map((row) => row.controlPoint)).toEqual([
      "Completeness",
      "Clarity",
      "Traceability",
      "Balance",
      "Approval",
    ])
  })

  it("previews the project's D1.8 and D1.13", () => {
    expect(
      p14.fields.flatMap((each) =>
        each.type === "pdfPreview" ? [each.source] : []
      )
    ).toEqual([{ tool: "D1.8" }, { tool: "D1.13" }])
  })
})

describe("submitting and approving", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("refuses to change a fixed row's system element or category", async () => {
    const values = ready()

    values.requirements[0]!.category = "Water"

    expect((await refusal(draft(values))).map((each) => each.row)).toContain(0)
  })

  it("passes a row written as N/A without its dropdowns", async () => {
    const values = ready()

    values.requirements[3] = {
      ...fixed[3]!,
      statement: " n/a ",
      tolerance: "N/A",
    }

    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft(values)).id },
    })

    expect(submitted.state).toBe("submitted")
  })

  it("refuses any other row with an empty cell, naming the row and column", async () => {
    const values = ready()

    delete values.requirements[2]!.priority
    values.requirements[5]!.tolerance = ""

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: (await draft(values)).id },
      })
    )

    expect(said.map(({ row, column }) => [row, column])).toEqual([
      [2, "priority"],
      [5, "tolerance"],
    ])
  })

  it("takes a row the LE adds, with its element picked and category typed", async () => {
    const values = ready()

    values.requirements.push({
      ...values.requirements[4]!,
      systemElement: "Output",
      category: "Husk",
    })

    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft(values)).id },
    })

    expect(submitted.state).toBe("submitted")
  })

  it("refuses a life phase that is not on P1.3", async () => {
    const values = ready()

    values.requirements[0]!.lifePhase = "Resale"

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: (await draft(values)).id },
      })
    )

    expect(said.map((each) => each.message)).toEqual([
      "Resale is not one of the options",
    ])
  })

  it("tells the HE on submit, and locks once the HE approves", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft()).id },
    })

    expect(submitted.state).toBe("submitted")
    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)

    const approved = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: submitted.id },
    })

    expect(approved.state).toBe("locked")
  })

  it("lets the HE send it back instead", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft()).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: submitted.id, reason: "Make SR-014 measurable" },
    })

    expect(back.state).toBe("draft")
  })
})
