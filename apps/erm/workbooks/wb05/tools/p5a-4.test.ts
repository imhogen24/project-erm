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
import { elaborateConstructionalStructureStart } from "@/server/design/elaborate-constructional-structure"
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

const p5a1Groups = [
  "Meat Holding Assembly",
  "Slice Thickness Adjustment Assembly",
  "Safety Assembly",
  "Safety Assembly",
]

// Everything before P5a.4, with P5a.3 locked unless `withP5a3` is false.
async function unblocked(withP5a3 = true) {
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

  await addRecord("P5a.1", {
    requirements: p5a1Groups.map((constructionalGroup) => ({
      constructionalGroup,
      requirement: "Requirement",
      relatedFunctions: "FID1",
      name: "Load meat on system",
    })),
  })

  await addRecord("P5a.2")

  if (withP5a3) {
    await addRecord("P5a.3")
  }
}

function groupsTable(): TableField {
  const field = p5a4.fields.find(
    (each) => each.type === "table" && each.key === "groups"
  )

  if (field?.type !== "table") {
    throw new Error("P5a.4 has no groups table")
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
    scene: await uploaded("concept.excalidraw.json", "application/json"),
    image: await uploaded("concept.png", "image/png"),
  }
}

async function sampleGroups() {
  // SAFETY: test fixture matches the P5a.4 groups payload shape.
  return [
    {
      constructionalGroup: "Meat Holding Assembly",
      dimensions: [
        { dimension: "Carriage travel", functions: "Hold and feed meat" },
        { dimension: "Spike spacing", functions: "Grip meat securely" },
      ],
      constructionGroupConcept: await drawn(),
    },
    {
      constructionalGroup: "Slice Thickness Adjustment Assembly",
      dimensions: [
        { dimension: "Stop range", functions: "Set slice thickness" },
      ],
      constructionGroupConcept: await drawn(),
    },
    {
      constructionalGroup: "Safety Assembly",
      dimensions: [
        { dimension: "Guard clearance", functions: "Protect operator" },
        {
          dimension: "Emergency stop reach",
          functions: "Stop machine quickly",
        },
      ],
      constructionGroupConcept: await drawn(),
    },
  ] as JsonObject[]
}

async function draft(groups: JsonObject[]) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P5a.4",
      cycle: 1,
      values: { groups },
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

describe("P5a.4 elaborate constructional structure", () => {
  it("opens on Tier 1, in the P5a folder, once P5a.3 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P5a.4"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P5a.3")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P5a.4")?.folder).toBe("P5a")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("starts with one block per different P5a.1 group in order, each with one empty dimension row, and shows the references", async () => {
    const start = await elaborateConstructionalStructureStart(
      database,
      projectId
    )

    expect(start).toEqual({
      groups: [
        { constructionalGroup: "Meat Holding Assembly", dimensions: [{}] },
        {
          constructionalGroup: "Slice Thickness Adjustment Assembly",
          dimensions: [{}],
        },
        { constructionalGroup: "Safety Assembly", dimensions: [{}] },
      ],
    })

    const refs = p5a4.fields
      .filter((field) => field.type === "pdfPreview")
      .map((field) => [
        field.label,
        field.source && "tool" in field.source ? field.source.tool : undefined,
      ])

    expect(refs).toEqual([
      ["Requirement Reference", "P5a.2"],
      ["Mathematical Model Ref", "P5a.3"],
    ])
  })

  it("lets the AE write it, the HE approve it, the LE, LD and CR read it, and no one else see it", async () => {
    const le = await addPerson("Lead Engineer", ["LE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const cr = await addPerson("CR Checker", ["CR"])
    const pm = await addPerson("Project Manager", ["PM"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "P5a.4", "write")).toBe(true)
    expect(await can(database, ae, projectId, "P5a.4", "approve")).toBe(false)

    expect(await can(database, he, projectId, "P5a.4", "approve")).toBe(true)
    expect(await can(database, he, projectId, "P5a.4", "write")).toBe(false)

    for (const reader of [le, ld, cr]) {
      expect(await can(database, reader, projectId, "P5a.4", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P5a.4", "write")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "P5a.4", "approve")).toBe(
        false
      )
    }

    for (const outsider of [pm, client]) {
      expect(await can(database, outsider, projectId, "P5a.4", "read")).toBe(
        false
      )
    }
  })

  it("renames a group, adds a fourth block, and keeps numbered dimension rows in order", async () => {
    const groups = await sampleGroups()

    const record = await draft([
      ...groups,
      {
        constructionalGroup: "Base Frame",
        dimensions: [
          { dimension: "Footprint", functions: "Support assemblies" },
        ],
        constructionGroupConcept: await drawn(),
      },
    ])

    const held = await getRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })
    // SAFETY: this test reads the same object shape it just saved.

    const saved = (held.payload.groups as JsonObject[]) ?? []

    expect(saved).toHaveLength(4)
    expect(saved[0]?.constructionalGroup).toBe("Meat Holding Assembly")
    expect(saved[3]?.constructionalGroup).toBe("Base Frame")

    const dims = groupsTable().columns.find(
      (column) => column.key === "dimensions"
    )

    expect(dims?.type).toBe("list")

    if (dims?.type === "list") {
      expect(dims.labels).toBe("numbers")
      expect(dims.confirmRemove).toBe(true)
      expect(dims.fields.map((field) => field.label)).toEqual([
        "Dimension",
        "Functions",
      ])
    }
  })

  it("refuses submit when a block is missing a group name, dimension, or canvas, naming the group", async () => {
    const groups = await sampleGroups()

    // SAFETY: this test removes one key to simulate a missing canvas.
    const { constructionGroupConcept: _removed, ...noCanvas } =
      groups[2] as JsonObject

    void _removed

    const record = await draft([
      { ...groups[0], constructionalGroup: "" },
      { ...groups[1], dimensions: [] },
      // SAFETY: remaining fields form a valid JsonObject for draft save.
      noCanvas as JsonObject,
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
          field: "groups",
          row: 0,
          column: "constructionalGroup",
          message: "Required",
        }),
        expect.objectContaining({
          field: "groups",
          row: 1,
          column: "dimensions",
          message: "Add at least one dimension",
        }),
        expect.objectContaining({
          field: "groups",
          row: 2,
          column: "constructionGroupConcept",
          message: emptyDrawing,
        }),
      ])
    )
  })

  it("submits, lets the HE write review notes, approve, or send it back, and tells the HE on submit", async () => {
    const record = await draft(await sampleGroups())

    const submitted = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")

    const notes = await listNotifications(database, he)
    expect(notes.some((note) => note.kind === "approval_needed")).toBe(true)

    const sentBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: {
        recordId: submitted.id,
        reason: "Safety Assembly needs the guard dimension.",
      },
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
        toolId: "P5a.4",
        cycle: 1,
        values: {
          groups: await sampleGroups(),
          reviewNotes: "Each group has clear dimensions and a concept.",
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
      "Each group has clear dimensions and a concept."
    )
  })

  it("shows each group with its dimensions and canvas, then the Review Notes in the PDF", async () => {
    const groups = await sampleGroups()

    const sections = sectionsOf(p5a4, {
      groups,
      reviewNotes: "Clear.",
    })

    expect(sections.map((section) => section.title)).toEqual([
      "Meat Holding Assembly",
      "Meat Holding Assembly: Construction group concept",
      "Slice Thickness Adjustment Assembly",
      "Slice Thickness Adjustment Assembly: Construction group concept",
      "Safety Assembly",
      "Safety Assembly: Construction group concept",
      "Details",
    ])

    const first = sections[0]!

    expect(first.kind).toBe("rows")

    if (first.kind === "rows") {
      expect(first.rows[0]?.label).toBe("Dimensions")
      expect(first.rows[0]?.value).toContain("1")
      expect(first.rows[0]?.value).toContain("Dimension: Carriage travel")
      expect(first.rows[0]?.value).toContain("Functions: Hold and feed meat")
    }

    const canvas = sections[1]!
    expect(canvas.kind).toBe("drawing")

    const firstCanvas = drawingOfValue(groups[0]!.constructionGroupConcept)
    expect(firstCanvas).toBeDefined()

    if (canvas.kind === "drawing") {
      expect(canvas.image).toBe(fileIdOf(firstCanvas?.image ?? ""))
    }

    const review = sections.at(-1)!

    expect(review.kind).toBe("rows")

    if (review.kind === "rows") {
      expect(review.rows).toEqual([{ label: "Review Notes", value: "Clear." }])
    }
  })
})
