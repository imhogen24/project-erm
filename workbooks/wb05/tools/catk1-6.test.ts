import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { serialOf } from "@/lib/fixed-rows"
import { pickPreviewKey } from "@/lib/multi-pick"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@/server/notifications/notifications"
import { can } from "@/server/permissions/permissions"
import {
  liveColumnOptionsOf,
  pickPreviewSources,
} from "@/server/records/options-from"
import {
  InvalidTransitionError,
  approveRecord,
  getRecord,
  saveDraft,
  sendBackRecord,
  sentBackReason,
  submitRecord,
} from "@/server/records/records"
import { ValidationError } from "@/server/records/validate"
import { tools } from "@/server/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@/server/workflow/workflow"

import { catk13 } from "./catk1-3"
import { catk14 } from "./catk1-4"
import { catk15 } from "./catk1-5"
import {
  catk16,
  planSteps,
  reviewAreas,
  specificationCategories,
} from "./catk1-6"
import { catk17 } from "./catk1-7"
import { catk21 } from "./catk2-1"
import { catk22 } from "./catk2-2"

const database = createTestDatabase()

// CATK1.7 and CATK2.1, which Workbook 5's map names after CATK1.6.
for (const tool of [catk13, catk14, catk15, catk16, catk17, catk21, catk22]) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const before = {
  wb01: ["D1.8", "D1.13", "D1.14", "D1.15", "T3.D1.15a", "D1.16"],
  wb02: ["D2.1", "D2.2", "D2.6", "D2.12", "D2.14"],
  wb03: ["D3.10"],
  wb04: ["D4.8"],
  wb05: ["CATK1.1", "CATK1.2"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so CATK1.6 waits for CATK1.5.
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

// Everything before CATK1.6, with CATK1.3 to CATK1.5 locked on a few
// requirements each, one of CATK1.4's written as "N/A", and CATK1.5 locked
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
    "CATK1.1",
    "CATK1.2",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("CATK1.3", {
    requirements: [
      { lifePhase: "Use", statement: "Slices meat evenly" },
      { lifePhase: "Cleaning", statement: "Strips down without tools" },
    ],
  })
  await addRecord("CATK1.4", {
    requirements: [
      { statement: "The system shall produce uniform meat slices" },
      { statement: "N/A" },
      { statement: "The blade shall be guarded" },
    ],
  })

  if (withEnvironmental) {
    await addRecord("CATK1.5", {
      requirements: [{ statement: "Food-grade materials only" }],
    })
  }
}

async function openSpecifications() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "CATK1.6"
  )
}

function table(key: string) {
  const field = catk16.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

const categories = specificationCategories.flatMap(([category, count]) =>
  Array.from({ length: count }, () => category)
)

// Every specification filled in, traced to SR-001 and ER-001, and every P2
// step Complete.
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
    planSteps: planSteps.map(
      ([
        processCode,
        processStep,
        description,
        keyOutput,
        responsible,
        approval,
      ]) => ({
        processCode: processCode!,
        processStep: processStep!,
        description: description!,
        keyOutput: keyOutput!,
        responsible: responsible!,
        approval: approval!,
        status: "Complete",
      })
    ),
  }
}

// The HE's review, decided as `overallDecision`.
function review(overallDecision: string, reviewerComments?: string) {
  return {
    reviewSummary: reviewAreas.map((reviewArea) => ({
      reviewArea,
      keyFindings: "Sound",
      decision: overallDecision,
    })),
    overallDecision,
    ...(reviewerComments && { reviewerComments }),
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft(database, le, {
    projectId,
    toolId: "CATK1.6",
    cycle: 1,
    values,
  })
}

async function submitted() {
  return submitRecord(database, le, (await draft()).id, transport)
}

// The HE answers the review on the submitted record.
async function reviewed(values: JsonObject) {
  const record = await getRecord(database, he, (await submitted()).id)

  return saveDraft(database, he, {
    projectId,
    toolId: "CATK1.6",
    cycle: 1,
    values: { ...ready(), ...values },
    expectedUpdatedAt: record.updatedAt,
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

describe("CATK1.6 design specifications with the P2 design plan strategy", () => {
  it("opens on Tier 1 once CATK1.5 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openSpecifications()).toEqual([])

    await addRecord("CATK1.5")

    expect(await openSpecifications()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openSpecifications()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, and the client, PM, AE, QA and CR read it", async () => {
    expect(await can(database, le, projectId, "CATK1.6", "write")).toBe(true)
    expect(await can(database, he, projectId, "CATK1.6", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "CATK1.6", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "CATK1.6", "write")).toBe(
        false
      )
    }

    const fo = await addPerson("Kofi Mensah", ["FO"])

    expect(await can(database, fo, projectId, "CATK1.6", "read")).toBe(false)
  })

  it("is in two parts, with the reference documents after both", () => {
    expect(catk16.parts?.map((part) => part.key)).toEqual(["a", "b"])
    expect(
      catk16.fields.map((field) => [field.key, field.part ?? null])
    ).toEqual([
      ["specifications", "a"],
      ["categoryGuide", "a"],
      ["systemFactors", "a"],
      ["controlCheckpoints", "a"],
      ["planSteps", "b"],
      ["reviewSummary", "b"],
      ["overallDecision", "b"],
      ["reviewerComments", "b"],
      ["needsAssessment", null],
      ["draftScope", null],
      ["projectBrief", null],
    ])
    expect(
      catk16.fields.flatMap((each) =>
        each.type === "pdfPreview" ? [each.source] : []
      )
    ).toEqual([{ tool: "D1.8" }, { tool: "D1.13" }, { tool: "D1.15" }])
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

  it("fixes the eight P2 steps on Pending, with no rows added, and six review areas", () => {
    const steps = table("planSteps")

    expect(steps.onlyFixedRows).toBe(true)
    expect(steps.fixedRows?.map((row) => row.processCode)).toEqual([
      "P2.1",
      "P2.2",
      "P2.3",
      "P2.4",
      "P2.5",
      "P2.6",
      "P2.7",
      "P2.8",
    ])
    expect(
      steps.columns.find((column) => column.key === "status")?.startsAs
    ).toBe("Pending")
    expect(
      table("reviewSummary").fixedRows?.map((row) => row.reviewArea)
    ).toEqual(reviewAreas)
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

    const live = await liveColumnOptionsOf(database, projectId, "CATK1.6")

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
      await pickPreviewSources(database, projectId, "CATK1.6")
    )

    expect(
      sources.get(
        pickPreviewKey("specifications", "sourceRequirement", "SR-003")
      )
    ).toEqual({ tool: "CATK1.4" })
    expect(
      sources.get(
        pickPreviewKey("specifications", "sourceRequirement", "LP-002")
      )
    ).toEqual({ tool: "CATK1.3" })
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
      submitRecord(database, le, (await draft(values)).id, transport)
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
      submitRecord(database, le, (await draft(values)).id, transport)
    )

    expect(said.map((each) => each.message)).toEqual([
      "SR-002 is not one of the options",
    ])
  })

  it("refuses while a P2 step is still Pending", async () => {
    const values = ready()

    values.planSteps[5]!.status = "Pending"

    const said = await refusal(
      submitRecord(database, le, (await draft(values)).id, transport)
    )

    expect(said.map((each) => each.message)).toEqual([
      "Every P2 step must be Complete",
    ])
  })

  it("refuses a ninth P2 step", async () => {
    const values = ready()

    values.planSteps.push({ ...values.planSteps[0]!, processCode: "P2.9" })

    expect(await refusal(draft(values))).not.toEqual([])
  })

  it("takes a specification the LE adds, its category picked", async () => {
    const values = ready()

    values.specifications.push({
      ...values.specifications[0]!,
      category: "Distribution",
    })

    expect(
      (await submitRecord(database, le, (await draft(values)).id, transport))
        .state
    ).toBe("submitted")
  })

  it("keeps the review out of the LE's hands", async () => {
    const saved = await draft({ ...ready(), ...review("Approved") })

    expect(saved.payload.overallDecision).toBeUndefined()
    expect(saved.payload.reviewSummary).toBeUndefined()
  })

  it("tells the HE on submit", async () => {
    await submitted()

    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)
  })
})

describe("the HE's review", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("locks on Approved once every review row is answered", async () => {
    const record = await reviewed(review("Approved"))

    expect(record.payload.overallDecision).toBe("Approved")
    expect(record.payload.specifications).toEqual(ready().specifications)

    expect(
      (await approveRecord(database, he, record.id, transport)).state
    ).toBe("locked")
  })

  it("refuses to approve with a review row unanswered", async () => {
    const values = review("Approved")

    values.reviewSummary[2]!.keyFindings = ""

    const record = await reviewed(values)

    const said = await refusal(
      approveRecord(database, he, record.id, transport)
    )

    expect(said.map(({ row, column }) => [row, column])).toEqual([
      [2, "keyFindings"],
    ])
  })

  it("refuses to approve on Revise, and to send back on Approved", async () => {
    const revise = await reviewed(review("Revise", "Tighten DS-004"))

    await expect(
      approveRecord(database, he, revise.id, transport)
    ).rejects.toThrow(InvalidTransitionError)

    const approved = await saveDraft(database, he, {
      projectId,
      toolId: "CATK1.6",
      cycle: 1,
      values: { ...ready(), ...review("Approved") },
      expectedUpdatedAt: revise.updatedAt,
    })

    await expect(
      sendBackRecord(database, he, approved.id, "", transport)
    ).rejects.toThrow(InvalidTransitionError)
  })

  it("sends Revise or Reject back with the Reviewer Comments as the reason", async () => {
    const record = await reviewed(review("Reject", "Targets are not realistic"))
    const back = await sendBackRecord(database, he, record.id, "", transport)

    expect(back.state).toBe("draft")
    expect(await sentBackReason(database, back)).toBe(
      "Targets are not realistic"
    )
  })

  it("needs the Reviewer Comments to send it back", async () => {
    const record = await reviewed(review("Revise"))

    const said = await refusal(
      sendBackRecord(database, he, record.id, "", transport)
    )

    expect(said.map((each) => each.field)).toEqual(["reviewerComments"])
  })
})
