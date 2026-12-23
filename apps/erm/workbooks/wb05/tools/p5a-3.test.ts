import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  drawingOfText,
  drawingOfValue,
  emptyDrawing,
} from "@imhogen/engine/fields/drawing-value"
import { fileIdOf, fileReference } from "@imhogen/engine/fields/file-reference"
import { newRow, rowNumber, serialOf } from "@imhogen/engine/fields/fixed-rows"
import { withoutRow } from "@imhogen/engine/fields/row-options"
import type { TableField } from "@imhogen/engine/tools/define-tool"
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

// Everything before P5a.3, with P5a.2 locked unless `withP5a2` is false.
async function unblocked(withP5a2 = true) {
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
    "P5a.1",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withP5a2) {
    await addRecord("P5a.2")
  }
}

// The variants table, as the page shows it.
function variantsTable(): TableField {
  const field = p5a3.fields.find(
    (each) => each.type === "table" && each.key === "variants"
  )

  if (field?.type !== "table") {
    throw new Error("P5a.3 has no variants table")
  }

  return field
}

const titles = [
  "Horizontal Bench-Top Layout",
  "Side-Mounted Motor Layout",
  "Direct-Drive Vertical Layout",
]

const models = [
  [
    "Blade Speed: N=(2πT/60P)",
    "Cutting Speed: V=πDN/60",
    "Slice Thickness: t=hb (wood block thickness)",
  ].join("\n"),
  [
    "Speed Ratio: Nb=Nm(Dm/Db)",
    "Cutting Speed: V=πDN/60",
    "Slice Thickness: t=hb",
  ].join("\n"),
  [
    "Motor Speed: Nb=Nm",
    "Cutting Speed: V=πDN/60",
    "Slice Thickness: t=hb",
  ].join("\n"),
]

// A file the AE uploaded to the project, as the canvas saves it.
async function uploaded(name: string, type: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, $3, $4, $5) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, type, ae, projectId]
  )

  return fileReference(rows[0]!.id)
}

// A saved canvas: its scene and its picture.
async function drawn() {
  return {
    scene: await uploaded("layout.excalidraw.json", "application/json"),
    image: await uploaded("layout.png", "image/png"),
  }
}

// The sample's three variants, each with a canvas.
async function sampleVariants(): Promise<JsonObject[]> {
  return Promise.all(
    titles.map(async (variantTitle, index) => ({
      variantTitle,
      mathematicalModel: models[index]!,
      layoutCanvas: await drawn(),
    }))
  )
}

// A row without one of its cells, as the form leaves an empty cell out.
function without(row: JsonObject, key: string): JsonObject {
  const rest: JsonObject = {}

  for (const [each, value] of Object.entries(row)) {
    if (each !== key) {
      rest[each] = value
    }
  }

  return rest
}

async function draft(rows: JsonObject[]) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P5a.3",
      cycle: 1,
      values: { variants: rows },
    },
  })
}

async function submitted(rows?: JsonObject[]) {
  const record = await draft(rows ?? (await sampleVariants()))

  return submitRecord({
    ctx: { database, actor: ae, transport },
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
  ae = await addPerson("Assigned Engineer", ["AE"])
  he = await addPerson("Head of Engineering", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P5a.3 constructional concept and math models", () => {
  it("opens on Tier 1, in the P5a folder, once P5a.2 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P5a.3"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P5a.2")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P5a.3")?.folder).toBe("P5a")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("starts with one empty V1, and numbers the variants V1, V2, V3", () => {
    const table = variantsTable()

    expect(table.startsWithRow).toBe(true)
    expect(table.confirmRemove).toBe(true)

    expect(table.columns.map((column) => column.label)).toEqual([
      "Variants",
      "Variant Title",
      "Mathematical Model",
      "Layout canvas",
    ])

    const id = table.columns[0]!

    expect(id.numbered).toEqual({ prefix: "V", digits: 1 })
    expect(serialOf(id.numbered, 0)).toBe("V1")
    expect(rowNumber(id, 1)).toBe("V2")
    expect(rowNumber(id, 2)).toBe("V3")

    expect(
      table.columns
        .filter((column) => column.required)
        .map((column) => column.key)
    ).toEqual(["variantTitle", "mathematicalModel", "layoutCanvas"])

    // A row the AE adds starts blank, with no canvas.
    const added = newRow(table)

    expect(added).toEqual({})
    expect(drawingOfText(added.layoutCanvas)).toBeUndefined()
  })

  it("lets the AE write it, the HE approve it, the LE, LD and CR read it, and no one else see it", async () => {
    const le = await addPerson("Lead Engineer", ["LE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const cr = await addPerson("CR Checker", ["CR"])
    const pm = await addPerson("Project Manager", ["PM"])
    const qa = await addPerson("QA Engineer", ["QA"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "P5a.3", "write")).toBe(true)
    expect(await can(database, ae, projectId, "P5a.3", "approve")).toBe(false)

    expect(await can(database, he, projectId, "P5a.3", "approve")).toBe(true)
    expect(await can(database, he, projectId, "P5a.3", "write")).toBe(false)

    for (const reader of [le, ld, cr]) {
      expect(await can(database, reader, projectId, "P5a.3", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P5a.3", "write")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "P5a.3", "approve")).toBe(
        false
      )
    }

    for (const outsider of [pm, qa, client]) {
      expect(await can(database, outsider, projectId, "P5a.3", "read")).toBe(
        false
      )
    }
  })

  it("keeps the saved variants and their canvases, and lets the AE add another", async () => {
    const rows = await sampleVariants()

    const added = [
      ...rows,
      {
        variantTitle: "Tilted Drum Layout",
        mathematicalModel: "Drum Speed: Nd=Nm(Dm/Dd)",
        layoutCanvas: await drawn(),
      },
    ]

    const record = await draft(added)

    const held = await getRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })

    // SAFETY: this test reads the same object shape it just saved.
    const saved = (held.payload.variants as JsonObject[]) ?? []

    expect(saved).toHaveLength(4)
    expect(saved[3]?.variantTitle).toBe("Tilted Drum Layout")
    expect(saved[3]?.layoutCanvas).toEqual(added[3]!.layoutCanvas)
  })

  it("drops a removed variant's canvas with it, not onto the variant that moves up", async () => {
    const rows = await sampleVariants()

    // The page keeps each row's canvas in its own cell, so removing V2 drops
    // V2's canvas and V3 keeps its own.
    const left = withoutRow(
      variantsTable().columns,
      rows.map((row) => ({
        ...row,
        layoutCanvas: JSON.stringify(row.layoutCanvas),
      })),
      1
    )

    expect(left.map((row) => row.variantTitle)).toEqual([
      "Horizontal Bench-Top Layout",
      "Direct-Drive Vertical Layout",
    ])
    expect(drawingOfText(String(left[1]?.layoutCanvas))).toEqual(
      rows[2]?.layoutCanvas
    )
    expect(rowNumber(variantsTable().columns[0]!, 1)).toBe("V2")
  })

  it("refuses submit when a variant has no title, model or canvas, naming the variant", async () => {
    const rows = await sampleVariants()

    const record = await draft([
      without(rows[0]!, "layoutCanvas"),
      without(rows[1]!, "variantTitle"),
      without(rows[2]!, "mathematicalModel"),
    ])

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      {
        field: "variants",
        row: 0,
        column: "layoutCanvas",
        message: emptyDrawing,
      },
      {
        field: "variants",
        row: 1,
        column: "variantTitle",
        message: "Required",
      },
      {
        field: "variants",
        row: 2,
        column: "mathematicalModel",
        message: "Required",
      },
    ])

    // The errors sit on V1, V2 and V3, as the table numbers them.
    expect(
      errors.map((error) =>
        rowNumber(variantsTable().columns[0]!, error.row ?? 0)
      )
    ).toEqual(["V1", "V2", "V3"])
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
        reason: "V2's model leaves out the blade diameter.",
      },
    })

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: record.id },
    })

    const withNotes = await saveDraft({
      ctx: { database, actor: he },
      input: {
        projectId,
        toolId: "P5a.3",
        cycle: 1,
        values: {
          variants: await sampleVariants(),
          reviewNotes:
            "The three layouts are drawn and their models are sound.",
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
      "The three layouts are drawn and their models are sound."
    )
  })

  it("shows each variant with its canvas, then the Review Notes in the PDF", async () => {
    const rows = await sampleVariants()

    const sections = sectionsOf(p5a3, {
      variants: rows,
      reviewNotes: "Clear.",
    })

    expect(sections.map((section) => section.title)).toEqual([
      "V1",
      "V1: Layout canvas",
      "V2",
      "V2: Layout canvas",
      "V3",
      "V3: Layout canvas",
      "Details",
    ])

    const first = sections[0]!

    expect(first.kind).toBe("rows")

    if (first.kind === "rows") {
      expect(first.rows).toEqual([
        { label: "Variant Title", value: titles[0]! },
        { label: "Mathematical Model", value: models[0]! },
      ])
    }

    const canvas = sections[1]!

    expect(canvas.kind).toBe("drawing")

    const firstCanvas = drawingOfValue(rows[0]!.layoutCanvas)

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
