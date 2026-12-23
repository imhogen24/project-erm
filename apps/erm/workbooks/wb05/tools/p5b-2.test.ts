import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  drawingOfValue,
  emptyDrawing,
} from "@imhogen/engine/fields/drawing-value"
import { fileIdOf, fileReference } from "@imhogen/engine/fields/file-reference"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { partDefinitiveSpecificationStart } from "@/server/design/part-definitive-specification"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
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

let ae: string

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

// Everything before P5b.2, with P5b.1 locked unless `withP5b1` is false.
async function unblocked(withP5b1 = true) {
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
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("P5a.1")
  await addRecord("P5a.2")
  await addRecord("P5a.3")
  await addRecord("P5a.4")
  await addRecord("P5a.5")

  if (withP5b1) {
    await addRecord("P5b.1")
  }
}

function partsTable(): TableField {
  const field = p5b2.fields.find(
    (each) => each.type === "table" && each.key === "parts"
  )

  if (field?.type !== "table") {
    throw new Error("P5b.2 has no parts table")
  }

  return field
}

async function uploaded(name: string, type: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, $3, $4, $5) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, type, ae, projectId]
  )

  return fileReference(rows[0]!.id)
}

async function drawn() {
  return {
    scene: await uploaded("part.excalidraw.json", "application/json"),
    image: await uploaded("part.png", "image/png"),
  }
}

async function sampleParts() {
  // SAFETY: literal matches the P5b.2 parts table shape for tests.
  return [
    {
      material: "Mild Steel Square Hollow Section (SHS), (40 × 40 × 3 mm)",
      materialTreatment:
        "Welded fabrication, ground smooth, anti-corrosion primer, food-grade epoxy paint (non-food-contact surfaces)",
      strengthAnalysisRef:
        "Static Frame Analysis; Deflection Analysis; Buckling Analysis",
      stateOfAssembly:
        "Frame (Welded primary structural assembly supporting all constructional groups)",
      cadFileName: "Base Frame MS-FR-001",
      cadProjectName: "",
      manufacturingNotes:
        "Cut SHS sections to length using a cold saw or abrasive cut-off machine. Weld using MIG welding while maintaining squareness.",
      toleranceNotes: "",
      partSketch: await drawn(),
      failureModes: [
        { failureMode: "Frame bending" },
        { failureMode: "Weld cracking" },
        { failureMode: "Corrosion" },
      ],
    },
    {
      material: "Stainless Steel Plate (304), 3 mm",
      materialTreatment: "Cut, folded, brushed finish",
      strengthAnalysisRef: "Static load analysis",
      stateOfAssembly: "Worktable (bolted to frame)",
      cadFileName: "Worktable MS-WT-001",
      cadProjectName: "",
      manufacturingNotes: "Cut plate to size and fold edges.",
      toleranceNotes: "",
      partSketch: await drawn(),
      failureModes: [
        { failureMode: "Surface corrosion" },
        { failureMode: "Bolt loosening" },
      ],
    },
  ] as JsonObject[]
}

async function draft(parts: JsonObject[]) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P5b.2",
      cycle: 1,
      values: { parts },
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
  ae = await addPerson("Assigned Engineer", ["AE"])
  he = await addPerson("Head of Engineering", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P5b.2 part definitive specification", () => {
  it("opens on Tier 1, in the P5b folder, once P5b.1 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P5b.2"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P5b.1")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P5b.2")?.folder).toBe("P5b")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("starts with one empty part block with one empty failure mode row", () => {
    const start = partDefinitiveSpecificationStart()

    expect(start).toEqual({
      parts: [
        {
          material: "",
          materialTreatment: "",
          strengthAnalysisRef: "",
          stateOfAssembly: "",
          cadFileName: "",
          cadProjectName: "",
          manufacturingNotes: "",
          toleranceNotes: "",
          partSketch: "",
          failureModes: [{ failureMode: "" }],
        },
      ],
    })

    expect(partsTable().startsWithRow).toBe(true)
    expect(partsTable().layout).toBe("blocks")
    expect(partsTable().rowName).toEqual({
      column: "cadFileName",
      fallback: "Part",
    })
  })

  it("lets the AE write it, the HE approve it, the PM, LE, LD and CR read it, and no one else see it", async () => {
    const pm = await addPerson("Project Manager", ["PM"])
    const le = await addPerson("Lead Engineer", ["LE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const cr = await addPerson("CR Checker", ["CR"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "P5b.2", "write")).toBe(true)
    expect(await can(database, ae, projectId, "P5b.2", "approve")).toBe(false)

    expect(await can(database, he, projectId, "P5b.2", "approve")).toBe(true)
    expect(await can(database, he, projectId, "P5b.2", "write")).toBe(false)

    for (const reader of [pm, le, ld, cr]) {
      expect(await can(database, reader, projectId, "P5b.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P5b.2", "write")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "P5b.2", "approve")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "P5b.2", "read")).toBe(false)
  })

  it("adds a second part and keeps numbered failure modes per part", async () => {
    const parts = await sampleParts()
    const record = await draft(parts)

    const held = await getRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })
    // SAFETY: this test reads the same object shape it just saved.

    const saved = (held.payload.parts as JsonObject[]) ?? []

    expect(saved).toHaveLength(2)
    expect(saved[0]?.cadFileName).toBe("Base Frame MS-FR-001")
    // SAFETY: this test reads the nested list shape it just saved.
    expect((saved[0]?.failureModes as JsonObject[]) ?? []).toHaveLength(3)
    // SAFETY: this test reads the nested list shape it just saved.
    expect((saved[1]?.failureModes as JsonObject[]) ?? []).toHaveLength(2)
  })

  it("refuses submit when a part is missing a required field, sketch, or failure mode, naming the part", async () => {
    const parts = await sampleParts()

    // SAFETY: this test removes one key to simulate a missing sketch.
    const { partSketch: _removed, ...noSketch } = parts[1] as JsonObject

    void _removed

    const record = await draft([
      { ...parts[0], material: "", failureModes: [] },
      // SAFETY: the spread copy keeps the part shape with sketch removed.
      noSketch as JsonObject,
    ])

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "parts",
          row: 0,
          column: "material",
          message: "Base Frame MS-FR-001: Required",
        }),
        expect.objectContaining({
          field: "parts",
          row: 0,
          column: "failureModes",
          message: "Base Frame MS-FR-001: Add at least one failure mode",
        }),
        expect.objectContaining({
          field: "parts",
          row: 1,
          column: "partSketch",
          message: `Worktable MS-WT-001: ${emptyDrawing}`,
        }),
      ])
    )
  })

  it("leaves CAD Project Name and Tolerance Notes optional", async () => {
    const parts = await sampleParts()

    const record = await draft([
      {
        // SAFETY: the sample part is a plain object for this test.
        ...(parts[0] as JsonObject),
        cadProjectName: "",
        toleranceNotes: "",
      },
    ])

    const submitted = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")
  })

  it("submits, lets the HE write review notes, approve, or send it back, and tells the HE on submit", async () => {
    const record = await draft(await sampleParts())

    const submitted = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")

    const notes = await listNotifications(database, he)
    expect(notes.some((note) => note.kind === "approval_needed")).toBe(true)

    const sentBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, reason: "Add tolerance notes." },
    })

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: submitted.id },
    })

    const withNotes = await saveDraft({
      ctx: { database, actor: he },
      input: {
        projectId,
        toolId: "P5b.2",
        cycle: 1,
        values: {
          parts: await sampleParts(),
          reviewNotes: "Specifications are clear.",
        },
        expectedUpdatedAt: resubmitted.updatedAt,
      },
    })

    const approved = await approveRecord({
      ctx: { database, actor: he },
      input: { recordId: withNotes.id },
    })

    expect(approved.state).toBe("locked")
    expect(approved.payload.reviewNotes).toBe("Specifications are clear.")
  })

  it("shows each part with its fields, sketch and failure modes, then the Review Notes in the PDF", async () => {
    const parts = await sampleParts()

    const sections = sectionsOf(p5b2, {
      parts,
      reviewNotes: "Clear.",
    })

    const titles = sections.map((section) => section.title)

    expect(titles).toContain("Details")
    expect(titles.some((title) => title.includes("Part Sketch"))).toBe(true)

    const review = sections.at(-1)!

    expect(review.kind).toBe("rows")

    if (review.kind === "rows") {
      expect(review.rows).toEqual([{ label: "Review Notes", value: "Clear." }])
    }

    const drawing = sections.find((section) => section.kind === "drawing")
    const firstSketch = drawingOfValue(parts[0]!.partSketch)

    expect(firstSketch).toBeDefined()

    if (drawing?.kind === "drawing") {
      expect(drawing.image).toBe(fileIdOf(firstSketch?.image ?? ""))
    }
  })
})
