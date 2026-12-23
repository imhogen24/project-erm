import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  drawingValue,
  emptyDrawing,
} from "@imhogen/engine/fields/drawing-value"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { finalOrganStructureStart } from "@/server/design/final-organ-structure"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { fileLinkFor } from "@imhogen/engine/files/files"
import type { Storages } from "@imhogen/engine/files/storage"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { withKeptRowCounts } from "@/server/records/kept-rows"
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

// P4.3 as it locked: Concepts A to C as Synthesis 1 to 3, then any
// syntheses the AE added, with `selected` (from 0) picked.
function evaluation(added = 0, selected = 0): JsonObject {
  const groups = Array.from({ length: 3 + added }, (_, index) => ({
    ...(index < 3 && { source: true }),
    scores: [],
    decision: index === selected ? "Selected" : "Not Selected",
  }))

  return { evaluation: { groups } }
}

// Everything before P4.5b, with P4.5a locked unless `withP45a` is false.
async function unblocked(withP45a = true, p43 = evaluation()) {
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
    "P4.4a",
    "P4.4b",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("P4.3", p43)
  await addRecord("D3.10", { authorized: "Yes" })

  if (withP45a) {
    await addRecord("P4.5a")
  }
}

// A file the LE uploaded to the project, as the canvas saves it.
async function uploaded(name: string, type: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, $3, $4, $5) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, type, le, projectId]
  )

  return fileReference(rows[0]!.id)
}

// A saved canvas: its scene and its picture.
async function drawn() {
  return {
    scene: await uploaded("organs.excalidraw.json", "application/json"),
    image: await uploaded("organs.png", "image/png"),
  }
}

// A table's rows as stored.
const blocks = z.array(z.record(z.string(), z.json()))

const notes = [
  "The operator selects the required slice thickness by installing a solid wooden spacer block.",
  "The operator turns a knob that moves the meat guide to set the slice thickness.",
  "A lever sets the thickness while a spiked carriage feeds the meat to the blade.",
]

// The blocks as P4.5b starts them, each filled with `fill`.
async function variants(fill: (index: number) => Promise<JsonObject>) {
  const start = await finalOrganStructureStart(database, projectId)
  const rows = blocks.parse(start.variants)

  return Promise.all(
    rows.map(async (row, index) => ({ ...row, ...(await fill(index)) }))
  )
}

async function draft(values: JsonObject) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P4.5b",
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

async function submitted() {
  const record = await draft({
    variants: await variants(async (index) => ({
      organStructure: await drawn(),
      notes: notes[index]!,
    })),
  })

  return submitRecord({
    ctx: { database, actor: le, transport },
    input: { recordId: record.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  transport = createFakeTransport()
  projectId = await addProject()
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P4.5b Final Organ Structure & Variants", () => {
  it("opens on Tier 1, outside any folder, once P4.5a locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P4.5b"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P4.5a")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P4.5b")?.folder).toBe(
      undefined
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the AE, LD, QA, CR and PM read it, and the client only once it locks", async () => {
    expect(await can(database, le, projectId, "P4.5b", "write")).toBe(true)
    expect(await can(database, he, projectId, "P4.5b", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kojo Antwi", "AE"],
      ["Ama Adjei", "LD"],
      ["Efua Mensah", "QA"],
      ["Abena Darko", "CR"],
      ["Ama Owusu", "PM"],
    ] as const) {
      const reader = await addPerson(name, [role])
      expect(await can(database, reader, projectId, "P4.5b", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P4.5b", "write")).toBe(
        false
      )
    }

    const client = await addPerson("Akosua Client", ["Client"])
    const record = await submitted()

    expect(
      (
        await getRecord({
          ctx: { database, actor: client },
          input: { recordId: record.id },
        })
      ).payload
    ).toEqual({})

    await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    const locked = await getRecord({
      ctx: { database, actor: client },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
    expect(locked.payload.variants).toHaveLength(3)
  })

  it("starts one block per P4.3 synthesis, ORGID 1 to 3, with P4.3's pick marked Selected", async () => {
    const start = await finalOrganStructureStart(database, projectId)

    expect(start.variants).toEqual([
      {
        synthesis: "Synthesis 1 · Concept A",
        decision: "Selected",
        orgId: "1",
      },
      { synthesis: "Synthesis 2 · Concept B", decision: "", orgId: "2" },
      { synthesis: "Synthesis 3 · Concept C", decision: "", orgId: "3" },
    ])
  })

  it("adds a block for a synthesis the AE added in P4.3, marked Selected when it was picked", async () => {
    projectId = await addProject()
    await unblocked(true, evaluation(1, 3))

    const start = await finalOrganStructureStart(database, projectId)

    expect(start.variants).toHaveLength(4)
    expect(blocks.parse(start.variants)[3]).toEqual({
      synthesis: "Synthesis 4",
      decision: "Selected",
      orgId: "4",
    })
    expect(
      blocks
        .parse(start.variants)
        .filter((each) => each.decision === "Selected")
    ).toHaveLength(1)
  })

  it("keeps the blocks fixed: no block added and none removed", async () => {
    const shown = await withKeptRowCounts(database, projectId, p45b)
    const table = shown.fields.find((field) => field.key === "variants")

    expect(table?.type === "table" && table.keptRows).toMatchObject({
      only: true,
      count: 3,
    })

    const full = await variants(async (index) => ({
      organStructure: await drawn(),
      notes: notes[index]!,
    }))

    const extra = await draft({
      variants: [
        ...full,
        { orgId: "4", organStructure: await drawn(), notes: "A fourth" },
      ],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: extra.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "variants",
          message: "Holds only the 3 rows it started on",
        }),
      ])
    )

    const fewer = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "P4.5b",
        cycle: 1,
        values: { variants: full.slice(0, 2) },
        expectedUpdatedAt: extra.updatedAt,
      },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: fewer.id },
        })
      )
    ).not.toEqual([])
  })

  it("refuses a submit with an empty canvas or no Notes, on that synthesis's block", async () => {
    const record = await draft({
      variants: await variants(async (index): Promise<JsonObject> =>
        index === 1 ? { notes: notes[1]! } : { organStructure: await drawn() }
      ),
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "variants",
          row: 1,
          column: "organStructure",
          message: emptyDrawing,
        }),
        expect.objectContaining({
          field: "variants",
          row: 0,
          column: "notes",
          message: "Required",
        }),
        expect.objectContaining({
          field: "variants",
          row: 2,
          column: "notes",
          message: "Required",
        }),
      ])
    )
    expect(errors).toHaveLength(3)
  })

  it("keeps each block's canvas files with the record", async () => {
    const record = await submitted()
    const rows = blocks.parse(record.payload.variants)

    // Stands in for UploadThing: a link that names the key it was made for.
    const storage: Storages = {
      uploadthing: {
        signedLink: async (key) => `https://signed.example/${key}`,
        read: async (key) => Buffer.from(key),
        write: async (name) => `made-${name}`,
        remove: async () => undefined,
      },
    }

    for (const row of rows) {
      const drawing = drawingValue.parse(row.organStructure)

      for (const reference of [drawing.scene, drawing.image]) {
        await expect(
          fileLinkFor(database, he, record.id, reference, storage)
        ).resolves.toMatch(/^https:\/\/signed\.example\//)
      }
    }
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock", async () => {
    const record = await submitted()

    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)

    const shown = await getRecord({
      ctx: { database, actor: he },
      input: { recordId: record.id },
    })

    const reviewed = await saveDraft({
      ctx: { database, actor: he },
      input: {
        projectId,
        toolId: "P4.5b",
        cycle: 1,
        values: {
          variants: shown.payload.variants!,
          reviewComments: "Concept A's spacer block is clear",
        },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe(
      "Concept A's spacer block is clear"
    )

    expect(
      (
        await approveRecord({
          ctx: { database, actor: he, transport },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("locked")
  })

  it("lets the HE send it back to the LE", async () => {
    const record = await submitted()

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: {
        recordId: record.id,
        reason: "Show the blade guard on Concept B",
      },
    })

    expect(back.state).toBe("draft")
  })

  it("puts each synthesis's block in the PDF, the selected one marked, then the Review Comments", () => {
    const image = "file:00000000-0000-4000-8000-000000000001"

    const sections = sectionsOf(p45b, {
      variants: [0, 1, 2].map((index) => ({
        synthesis: `Synthesis ${index + 1} · Concept ${"ABC"[index]}`,
        decision: index === 0 ? "Selected" : "",
        orgId: String(index + 1),
        organStructure: { scene: image, image },
        notes: notes[index]!,
      })),
      reviewComments: "Approved",
    })

    expect(sections.map((each) => each.kind)).toEqual([
      "rows",
      "drawing",
      "rows",
      "rows",
      "drawing",
      "rows",
      "rows",
      "drawing",
      "rows",
      "rows",
    ])
    expect(sections[0]).toMatchObject({
      title: "Synthesis 1 · Concept A",
      rows: [
        { label: "Decision", value: "Selected" },
        { label: "ORGID", value: "1" },
      ],
    })
    expect(sections[1]).toMatchObject({
      kind: "drawing",
      title: "Synthesis 1 · Concept A: Organ structure canvas",
      image: "00000000-0000-4000-8000-000000000001",
    })
    expect(sections[2]).toMatchObject({
      rows: [{ label: "Notes", value: notes[0] }],
    })
    expect(sections[3]).toMatchObject({
      title: "Synthesis 2 · Concept B",
      rows: [{ label: "ORGID", value: "2" }],
    })
    expect(sections[9]).toMatchObject({
      rows: [{ label: "Review Comments", value: "Approved" }],
    })
  })
})
