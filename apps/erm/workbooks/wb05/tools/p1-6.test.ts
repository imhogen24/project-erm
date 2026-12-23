import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
import { pickPreviewKey } from "@imhogen/engine/fields/multi-pick"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import {
  liveColumnOptionsOf,
  pickPreviewSources,
} from "@imhogen/engine/records/options-from"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { p13 } from "./p1-3"
import { p14 } from "./p1-4"
import { p15 } from "./p1-5"
import { p16, specificationCategories } from "./p1-6"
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

// P2.1 to P3a.2, which Workbook 5's map names after P1.6.
for (const tool of [
  p13,
  p14,
  p15,
  p16,
  p21,
  p22,
  p3a1,
  p3a2,
  p3a3,
  p3b1,
  p3b2,
  p3b3,
  p41a,
  p41b,
  p42a,
  p42b,
  p43,
  p44a,
  p44b,
  p45a,
  p45b,
  p5a1,
  p5a2,
  p5a3,
  p5a4,
  p5a5,
  p5b1,
  p5b2,
  p61,
  p62,
]) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const before = {
  wb01: ["D1.8", "D1.13", "D1.14", "D1.15", "T3.D1.15a", "D1.16"],
  wb02: ["D2.1", "D2.2", "D2.6", "D2.12", "D2.14"],
  wb03: ["D3.10"],
  wb04: ["D4.8"],
  wb05: ["P1.1", "P1.2"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so P1.6 waits for P1.5.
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
    ["Meat Slicer", requestId, track]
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

// Everything before P1.6, with P1.3 to P1.5 locked on a few
// requirements each, one of P1.4's written as "N/A", and P1.5 locked
// unless `withEnvironmental` is false.
async function unblocked(withEnvironmental = true) {
  for (const toolId of [
    "D1.14",
    "D1.15",
    "D1.16",
    "D2.1",
    "D2.2",
    "D2.6",
    "D2.12",
    "D2.14",
    "D4.8",
    "P1.1",
    "P1.2",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("P1.3", {
    requirements: [
      { lifePhase: "Use", statement: "Slices meat evenly" },
      { lifePhase: "Cleaning", statement: "Strips down without tools" },
    ],
  })
  await addRecord("P1.4", {
    requirements: [
      { statement: "The system shall produce uniform meat slices" },
      { statement: "N/A" },
      { statement: "The blade shall be guarded" },
    ],
  })

  if (withEnvironmental) {
    await addRecord("P1.5", {
      requirements: [{ statement: "Food-grade materials only" }],
    })
  }
}

async function openSpecifications() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P1.6"
  )
}

function table(key: string) {
  const field = p16.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

const categories = specificationCategories.flatMap(([category, count]) =>
  Array.from({ length: count }, () => category)
)

// Every specification filled in, traced to SR-001 and ER-001.
function ready() {
  return {
    specifications: categories.map((category) => ({
      category,
      statement: "Slice thickness is adjustable",
      target: "2 - 20 mm adjustable range",
      unit: "mm",
      measurementMethod: "Vernier caliper measurement",
      sourceRequirement: "SR-001, ER-001",
      systemElement: "Process",
      propertyClass: "Geometry",
      priority: "F",
    })),
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P1.6",
      cycle: 1,
      values,
    },
  })
}

async function submitted() {
  return submitRecord({
    ctx: { database, actor: le, transport },
    input: { recordId: (await draft()).id },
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

describe("P1.6 master design specification", () => {
  it("opens on Tier 1 once P1.5 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openSpecifications()).toEqual([])

    await addRecord("P1.5")

    expect(await openSpecifications()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openSpecifications()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, and the client, PM, AE, QA and CR read it", async () => {
    expect(await can(database, le, projectId, "P1.6", "write")).toBe(true)
    expect(await can(database, he, projectId, "P1.6", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P1.6", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P1.6", "write")).toBe(
        false
      )
    }

    const fo = await addPerson("Kofi Mensah", ["FO"])

    expect(await can(database, fo, projectId, "P1.6", "read")).toBe(false)
  })

  it("holds only the specifications, with no P2 steps or review", () => {
    expect(p16.parts).toBeUndefined()
    expect(p16.submitWhen).toBeUndefined()
    expect(p16.reviewDecides).toBeUndefined()
    expect(p16.fields.map((field) => field.key)).toEqual([
      "specifications",
      "categoryGuide",
      "systemFactors",
      "controlCheckpoints",
    ])
  })

  it("starts on 26 specifications under fixed categories, numbered DS-001 to DS-026", () => {
    const specifications = table("specifications")
    const id = specifications.columns[0]!

    expect(specifications.fixedRows).toHaveLength(26)
    expect(specifications.fixedRows?.[4]).toEqual({
      category: "Function Properties",
    })
    expect(specifications.fixedRows?.[25]).toEqual({ category: "End-of-Life" })
    expect(serialOf(id.numbered, 0)).toBe("DS-001")
    expect(serialOf(id.numbered, 26)).toBe("DS-027")
  })

  it("shows the guides and control checkpoints read only, the factors beside the categories", () => {
    expect(table("categoryGuide").readOnly).toBe(true)
    expect(table("systemFactors").beside).toBe(true)
    expect(
      table("controlCheckpoints").fixedRows?.map((row) => row.requirement)
    ).toEqual([
      "All specifications defined",
      "Targets must be realistic",
      "All specs must link to requirements",
      "Must be testable",
      "Must be approved before CATK2",
    ])
  })

  it("offers the project's LP-, SR- and ER- requirements with their statements, leaving out N/A", async () => {
    await unblocked()

    const live = await liveColumnOptionsOf(database, projectId, "P1.6")

    expect(live.get("specifications")?.get("sourceRequirement")).toEqual([
      "LP-001: Slices meat evenly",
      "LP-002: Strips down without tools",
      "SR-001: The system shall produce uniform meat slices",
      "SR-003: The blade shall be guarded",
      "ER-001: Food-grade materials only",
    ])
  })

  it("opens each picked requirement's own tool", async () => {
    await unblocked()

    const sources = new Map(
      await pickPreviewSources(database, projectId, "P1.6")
    )

    expect(
      sources.get(
        pickPreviewKey("specifications", "sourceRequirement", "SR-003")
      )
    ).toEqual({ tool: "P1.4" })
    expect(
      sources.get(
        pickPreviewKey("specifications", "sourceRequirement", "LP-002")
      )
    ).toEqual({ tool: "P1.3" })
  })
})

describe("submitting", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("refuses a specification with an empty cell or no source requirement", async () => {
    const values = ready()

    values.specifications[1]!.unit = ""
    values.specifications[3]!.sourceRequirement = ""

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: (await draft(values)).id },
      })
    )

    expect(said.map(({ row, column }) => [row, column])).toEqual([
      [1, "unit"],
      [3, "sourceRequirement"],
    ])
  })

  it("refuses a requirement that is not on the project", async () => {
    const values = ready()

    values.specifications[0]!.sourceRequirement = "SR-001, SR-002"

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: (await draft(values)).id },
      })
    )

    expect(said.map((each) => each.message)).toEqual([
      "SR-002 is not one of the options",
    ])
  })

  it("takes a specification the LE adds, its category picked", async () => {
    const values = ready()

    values.specifications.push({
      ...values.specifications[0]!,
      category: "Distribution",
    })

    expect(
      (
        await submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: (await draft(values)).id },
        })
      ).state
    ).toBe("submitted")
  })

  it("tells the HE on submit", async () => {
    await submitted()

    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)
  })
})

describe("the HE's approval", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("locks on Approve, with the specifications kept", async () => {
    const record = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: (await submitted()).id },
    })

    expect(record.state).toBe("locked")
    expect(record.payload.specifications).toEqual(ready().specifications)
  })

  it("sends it back with the HE's reason", async () => {
    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: (await submitted()).id, reason: "Tighten DS-004" },
    })

    expect(back.state).toBe("draft")
    expect(await sentBackReason(database, back)).toBe("Tighten DS-004")
  })
})
