import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { detailedConstructionalRequirementsStart } from "@/server/design/constructional-requirements"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb05 } from "@/server/workflow/wb05"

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

for (const tool of [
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
  wb05: ["P1.1", "P1.2", "P1.3", "P1.4", "P1.5", "P1.6", "P2.1", "P2.2"],
}

registerTestTools(before)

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

    if (role === "Client") continue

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

// P3b.1 functions P5a.1 picks from (fid is numbered by the app, not stored).
const functions = [
  { name: "Position Meat" },
  { name: "Set Thickness" },
  { name: "Switch Power" },
  { name: "Convert Electrical Energy" },
  { name: "Transmit Torque" },
  { name: "Rotate Blade" },
  { name: "Guard Blade" },
  { name: "Guide Carriage" },
  { name: "Feed Meat" },
  { name: "Slice Meat" },
  { name: "Collect Slices" },
  { name: "Remove Slices" },
  { name: "Stop Machine" },
  { name: "Isolate Power" },
]

const p5a1Rows: JsonObject[] = [
  {
    constructionalGroup: "Meat Holding Assembly",
    requirement:
      "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing.",
    relatedFunctions: "FID1",
    name: "Load meat on system",
  },
  {
    constructionalGroup: "Slice Thickness Adjustment Assembly",
    requirement:
      "Provide adjustable slice thickness settings between 20 mm and 100 mm.",
    relatedFunctions: "FID2",
    name: "Set thickness of Slice",
  },
  {
    constructionalGroup: "Safety Assembly",
    requirement:
      "Prevent direct operator contact with the cutting blade during normal operation.",
    relatedFunctions: "FID3, FID4, FID5",
    name: "Operator Safety",
  },
]

// Everything before P5a.2, with P5a.1 locked unless `withP5a1` is false.
async function unblocked(withP5a1 = true) {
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
    ...before.wb05,
    "P3a.1",
    "P3a.2",
    "P3a.3",
    "P3b.1",
    "P3b.2",
    "P3b.3",
    "P4.1a",
    "P4.1b",
    "P4.2a",
    "P4.2b",
    "P4.3",
    "P4.4a",
    "P4.4b",
    "P4.5a",
    "P4.5b",
  ]) {
    await addRecord(toolId, toolId === "P3b.1" ? { functions } : {})
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withP5a1) {
    await addRecord("P5a.1", { requirements: p5a1Rows })
  }
}

const seededRows: JsonObject[] = [
  {
    constructionalGroup: "Meat Holding Assembly",
    requirement:
      "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing.",
    category: "Functional",
    class: "Structural",
    tolerances: "Deflection ≤ 1 mm",
    priority: "F",
    analysisMethod: "Structural analysis (FEA)/Load test",
  },
  {
    constructionalGroup: "Slice Thickness Adjustment Assembly",
    requirement:
      "Provide adjustable slice thickness settings between 20 mm and 100 mm.",
    category: "Functional",
    class: "Performance",
    tolerances: "80 % conversion rate",
    priority: "W",
    analysisMethod: "Electrical testing",
  },
  {
    constructionalGroup: "Safety Assembly",
    requirement:
      "Prevent direct operator contact with the cutting blade during normal operation.",
    category: "Safety",
    class: "Safety",
    tolerances: "No exposed blade contact",
    priority: "F",
    analysisMethod: "Functional test",
  },
]

async function draft(rows: JsonObject[]) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P5a.2",
      cycle: 1,
      values: { requirements: rows },
    },
  })
}

async function submitted(rows: JsonObject[] = seededRows) {
  const record = await draft(rows)

  return submitRecord({
    ctx: { database, actor: le, transport },
    input: { recordId: record.id },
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
  le = await addPerson("Lead Engineer", ["LE"])
  he = await addPerson("Head of Engineering", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P5a.2 detailed constructional requirements", () => {
  it("opens on Tier 1, in the P5a folder, once P5a.1 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P5a.2"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P5a.1", { requirements: p5a1Rows })

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P5a.2")?.folder).toBe("P5a")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("starts with P5a.1's requirements, Group/Part and Requirement copied in", async () => {
    const start = await detailedConstructionalRequirementsStart(
      database,
      projectId
    )

    expect(start).toEqual({
      requirements: [
        {
          constructionalGroup: "Meat Holding Assembly",
          requirement:
            "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing.",
        },
        {
          constructionalGroup: "Slice Thickness Adjustment Assembly",
          requirement:
            "Provide adjustable slice thickness settings between 20 mm and 100 mm.",
        },
        {
          constructionalGroup: "Safety Assembly",
          requirement:
            "Prevent direct operator contact with the cutting blade during normal operation.",
        },
      ],
    })
  })

  it("lets the LE write it, the HE approve it, the PM, AE, QA and CR read it, and no one else see it", async () => {
    const pm = await addPerson("Project Manager", ["PM"])
    const ae = await addPerson("Assigned Engineer", ["AE"])
    const qa = await addPerson("QA Engineer", ["QA"])
    const cr = await addPerson("CR Checker", ["CR"])
    const fo = await addPerson("Field Officer", ["FO"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, le, projectId, "P5a.2", "write")).toBe(true)
    expect(await can(database, he, projectId, "P5a.2", "approve")).toBe(true)

    for (const reader of [pm, ae, qa, cr]) {
      expect(await can(database, reader, projectId, "P5a.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P5a.2", "write")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "P5a.2", "approve")).toBe(
        false
      )
    }

    for (const outsider of [fo, client]) {
      expect(await can(database, outsider, projectId, "P5a.2", "read")).toBe(
        false
      )
    }
  })

  it("keeps the saved rows and lets the LE add a row", async () => {
    const added = [
      ...seededRows,
      {
        constructionalGroup: "Food Contact Components",
        requirement:
          "All meat-contact components shall be manufactured from food-grade materials.",
        category: "Constraint",
        class: "Material",
        tolerances: "Stainless Steel Grade 304 or food-grade equivalent",
        priority: "F",
        analysisMethod: "Material certification",
      },
    ]

    const record = await draft(added)

    const held = await getRecord({
      ctx: { database, actor: le },
      input: { recordId: record.id },
    })

    // SAFETY: this test reads the same object shape it just saved.
    const rows = (held.payload.requirements as JsonObject[]) ?? []

    expect(rows).toHaveLength(4)
    expect(rows[3]?.constructionalGroup).toBe("Food Contact Components")
    expect(rows[3]?.class).toBe("Material")
  })

  it("refuses submit when a row is missing a required field, naming the RQN", async () => {
    const record = await draft([
      {
        ...seededRows[0],
        analysisMethod: "",
      },
      seededRows[1]!,
      seededRows[2]!,
    ])

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors[0]?.message).toBe("Required")
    expect(errors[0]?.row).toBe(0)
    expect(errors[0]?.column).toBe("analysisMethod")
  })

  it("editing a copied requirement here leaves P5a.1 unchanged", async () => {
    await draft([
      {
        ...seededRows[0],
        requirement: "Changed here only.",
      },
      seededRows[1]!,
      seededRows[2]!,
    ])

    const p5a1Record = await getRecord({
      ctx: { database, actor: le },
      input: {
        recordId: (
          await database.pool.query<{ id: string }>(
            "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'P5a.1'",
            [projectId]
          )
        ).rows[0]!.id,
      },
    })

    // SAFETY: this test reads the same object shape it just saved.
    const rows = (p5a1Record.payload.requirements as JsonObject[]) ?? []

    expect(rows[0]?.requirement).toBe(
      "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing."
    )
  })

  it("submits, lets the HE write review notes, approve, or send it back, and tells the HE on submit", async () => {
    const record = await submitted()

    expect(record.state).toBe("submitted")

    const notes = await listNotifications(database, he)

    expect(notes.some((note) => note.kind === "approval_needed")).toBe(true)

    const sentBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: {
        recordId: record.id,
        reason: "Add the missing tolerance units.",
      },
    })

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: record.id },
    })

    const withNotes = await saveDraft({
      ctx: { database, actor: he },
      input: {
        projectId,
        toolId: "P5a.2",
        cycle: 1,
        values: {
          requirements: seededRows,
          reviewNotes: "Requirements are measurable and traceable.",
        },
        expectedUpdatedAt: resubmitted.updatedAt,
      },
    })

    const approved = await approveRecord({
      ctx: { database, actor: he },
      input: { recordId: withNotes.id },
    })

    expect(approved.state).toBe("locked")
    expect(approved.payload.reviewNotes).toBe(
      "Requirements are measurable and traceable."
    )
  })

  it("shows the table and review notes in the PDF, and exposes the six reference PDFs", async () => {
    // SAFETY: the filter above keeps only pdfPreview fields, which carry a source.tool.
    const referenceKeys = p5a2.fields
      .filter((field) => field.type === "pdfPreview")
      .map((field) => (field.source as { tool: string }).tool)

    expect(referenceKeys).toEqual([
      "P1.1",
      "P1.2",
      "P1.3",
      "P1.4",
      "P1.5",
      "P1.6",
    ])

    const sections = sectionsOf(p5a2, {
      requirements: seededRows,
      reviewNotes: "Clear.",
    })

    const table = sections.find((section) => section.kind === "table")

    expect(table?.kind).toBe("table")

    if (table?.kind === "table") {
      expect(table.rows[0]).toEqual([
        "1",
        "Meat Holding Assembly",
        "Securely support meat specimens weighing 0.5–5 kg without displacement during slicing.",
        "Functional",
        "Structural",
        "Deflection ≤ 1 mm",
        "F",
        "Structural analysis (FEA)/Load test",
      ])
    }

    const notes = sections.find((section) =>
      section.kind === "rows"
        ? section.rows.some((row) => row.label === "Review Notes")
        : false
    )

    expect(notes?.kind).toBe("rows")

    if (notes?.kind === "rows") {
      expect(
        notes.rows.find((row) => row.label === "Review Notes")?.value
      ).toBe("Clear.")
    }
  })
})
