import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import {
  FileNotFoundError,
  fileContentFor,
  fileLinkFor,
} from "@imhogen/engine/files/files"
import type { Storages } from "@imhogen/engine/files/storage"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { recordContent } from "@/server/pdf/record-pdf"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { matrixStart } from "@/server/design/morphological-matrix"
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

// Workbook 5 keeps its real order, so P4.1a waits for P3b.3.
loadUnorderedWorkflow({
  wb01: before.wb01,
  wb02: before.wb02,
  wb03: before.wb03,
  wb04: before.wb04,
})

// Stands in for UploadThing: a file's bytes are its key.
const fakeStorage: Storages = {
  uploadthing: {
    signedLink: async (key) => `https://signed.example/${key}`,
    read: async (key) => Buffer.from(key),
    write: async (name) => name,
    remove: async () => undefined,
  },
}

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

// The sample's P3b.1 functions, from "Position Meat" to "Disconnect
// Electric Power".
const functions = [
  "Position Meat",
  "Adjust Slice Thickness",
  "Start Machine",
  "Convert Electrical Energy",
  "Rotate Blade",
  "Slice Meat",
  "Feed Meat",
  "Hold Meat",
  "Guard Blade",
  "Collect Slices",
  "Stop Machine",
  "Clean Machine",
  "Sharpen Blade",
  "Disconnect Electric Power",
].map((name) => ({ name }))

// Everything before P4.1a, with P3b.3 locked unless `withDiagram` is false.
async function unblocked(withDiagram = true) {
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
    "P3b.2",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("P3b.1", { functions })

  if (withDiagram) {
    await addRecord("P3b.3")
  }
}

// A file the AE uploaded to the project, as the canvas saves it.
async function uploaded(name: string, type: string, on = projectId) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, $3, $4, $5) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, type, ae, on]
  )

  return fileReference(rows[0]!.id)
}

// A saved canvas: its scene and its picture.
async function drawn() {
  return {
    scene: await uploaded("option.excalidraw.json", "application/json"),
    image: await uploaded("option.png", "image/png"),
  }
}

// The matrix with every function named once, and `options` for FID 2.
function matrixWith(options: JsonObject[]) {
  return functions.map((each, index) => ({
    name: each.name,
    options: index === 1 ? options : [{ name: `${each.name} A` }],
  }))
}

async function draft(values: JsonObject, after?: { updatedAt: Date }) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P4.1a",
      cycle: 1,
      values,
      expectedUpdatedAt: after?.updatedAt,
    },
  })
}

async function keyOf(reference: string) {
  const { rows } = await database.pool.query<{ key: string }>(
    "SELECT key FROM files WHERE id = $1",
    [reference.slice("file:".length)]
  )

  return rows[0]!.key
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
  ae = await addPerson("Kojo Antwi", ["AE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P4.1a morphological matrix (main functions)", () => {
  it("opens on Tier 1, outside any folder, once P3b.3 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P4.1a"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P3b.3")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P4.1a")?.folder).toBe(
      undefined
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write it, the HE approve it, the LE and CR read it, and no one else", async () => {
    expect(await can(database, ae, projectId, "P4.1a", "write")).toBe(true)
    expect(await can(database, he, projectId, "P4.1a", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kwame Boateng", "LE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P4.1a", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P4.1a", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Ama Adjei", "LD"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P4.1a", "read")).toBe(
        false
      )
    }
  })

  it("starts on one row per P3b.1 function, in FID order, each with one empty option", async () => {
    const start = await matrixStart(database, projectId)
    // SAFETY: the start holds the matrix's rows, built from P3b.1.
    const rows = start.matrix as JsonObject[]

    expect(rows).toHaveLength(14)
    expect(rows[0]).toEqual({ name: "Position Meat", options: [{}] })
    expect(rows[13]).toEqual({
      name: "Disconnect Electric Power",
      options: [{}],
    })
  })

  it("saves options with a name and a picture", async () => {
    const picture = await drawn()

    const options: JsonObject[] = [
      { name: "Slice Thickness A", picture },
      { name: "Slice Thickness B" },
    ]

    const saved = await draft({ matrix: matrixWith(options) })

    // SAFETY: the saved matrix is the rows just written.
    expect((saved.payload.matrix as JsonObject[])[1]!.options).toEqual(options)
  })

  it("refuses an option that is not a name and a drawing", async () => {
    for (const wrong of [
      [{ name: 3 }],
      [{ name: "A", picture: "a sketch" }],
      [{ name: "A", colour: "red" }],
      "Slice Thickness A",
    ]) {
      // SAFETY: each wrong value is sent as options to be refused.
      expect(
        await refusal(draft({ matrix: matrixWith(wrong as JsonObject[]) }))
      ).toEqual([expect.objectContaining({ field: "matrix", row: 1 })])
    }
  })

  it("refuses to submit an option with no name, or a function with no option", async () => {
    const unnamed = await draft({
      matrix: matrixWith([
        { name: "Slice Thickness A" },
        { picture: await drawn() },
      ]),
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: unnamed.id },
        })
      )
    ).toEqual([
      {
        field: "matrix",
        row: 1,
        column: "options",
        message: "Option 2B needs a name",
      },
    ])

    const empty = await draft({ matrix: matrixWith([]) }, unnamed)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: empty.id },
        })
      )
    ).toEqual([
      {
        field: "matrix",
        row: 1,
        column: "options",
        message: "Add at least one option",
      },
    ])
  })

  it("refuses to submit with a function row removed, renamed or added", async () => {
    const matrix = matrixWith([{ name: "Slice Thickness A" }])

    let record: Awaited<ReturnType<typeof draft>> | undefined

    for (const wrong of [
      matrix.slice(0, 13),
      matrix.map((row, index) =>
        index === 0 ? { ...row, name: "Load Meat" } : row
      ),
      [...matrix, { name: "Extra", options: [{ name: "X" }] }],
    ]) {
      record = await draft({ matrix: wrong }, record)

      expect(
        await refusal(
          submitRecord({
            ctx: { database, actor: ae, transport },
            input: { recordId: record.id },
          })
        )
      ).not.toEqual([])

      record = await getRecord({
        ctx: { database, actor: ae },
        input: { recordId: record.id },
      })
    }
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock it", async () => {
    const matrix = matrixWith([
      { name: "Slice Thickness A", picture: await drawn() },
    ])

    const record = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: (await draft({ matrix })).id },
    })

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
        toolId: "P4.1a",
        cycle: 1,
        values: { matrix, reviewComments: "Add a roller option" },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Add a roller option")

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
  })

  it("lets the HE send it back to the AE", async () => {
    const record = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: {
        recordId: (
          await draft({ matrix: matrixWith([{ name: "Slice Thickness A" }]) })
        ).id,
      },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id, reason: "Give each option a picture" },
    })

    expect(back.state).toBe("draft")
  })

  it("opens an option's picture for a reader, and nothing the record does not hold", async () => {
    const picture = await drawn()

    const record = await draft({
      matrix: matrixWith([{ name: "Slice Thickness A", picture }]),
    })

    const le = await addPerson("Kwame Boateng", ["LE"])

    await expect(
      fileLinkFor(database, le, record.id, picture.image, fakeStorage)
    ).resolves.toBe(`https://signed.example/${await keyOf(picture.image)}`)

    const scene = await fileContentFor(
      database,
      le,
      record.id,
      picture.scene,
      fakeStorage
    )

    expect(scene.bytes.toString()).toBe(await keyOf(picture.scene))

    const stray = await uploaded("other.png", "image/png")

    await expect(
      fileContentFor(database, le, record.id, stray, fakeStorage)
    ).rejects.toBeInstanceOf(FileNotFoundError)
  })

  it("draws the matrix in the PDF: a row per function, a card per option with its picture", async () => {
    const picture = await drawn()

    const matrix = matrixWith([
      { name: "Slice Thickness A", picture },
      { name: "Slice Thickness B" },
    ])

    const [section] = sectionsOf(p41a, { matrix })

    expect(section).toMatchObject({
      kind: "cardTable",
      title: "Morphological Matrix",
      cardsTitle: "Principles and Organs",
    })

    const row = section!.kind === "cardTable" ? section.rows[1]! : undefined

    expect(row).toEqual({
      heading: [
        { text: "2", bold: false },
        { text: "Adjust Slice Thickness", bold: true },
      ],
      cards: [
        {
          label: "2A",
          lines: ["Slice Thickness A"],
          image: picture.image.slice("file:".length),
        },
        { label: "2B", lines: ["Slice Thickness B"], image: undefined },
      ],
      notes: [{ label: "Remarks", value: "—" }],
    })

    const record = await draft({ matrix })

    const { content } = await recordContent(
      database,
      ae,
      record.id,
      fakeStorage
    )

    const drawnSection = content.sections.find(
      (each) => each.kind === "cardTable"
    )

    expect(
      drawnSection?.kind === "cardTable" && drawnSection.rows[1]!.cards[0]!.png
    ).toEqual(Buffer.from(await keyOf(picture.image)))
  })
})

describe("a list column", () => {
  const listTool = (extra: JsonObject) =>
    defineTool({
      id: "X1.1",
      name: "Matrix",
      workbook: "wb05",
      fields: [
        {
          key: "rows",
          label: "Rows",
          type: "table",
          columns: [
            { key: "id", label: "ID", type: "text" },
            {
              key: "options",
              label: "Options",
              type: "list",
              labels: "letters",
              itemName: "option",
              fields: [{ key: "name", label: "Name", type: "text" }],
              ...extra,
            },
          ],
        },
      ],
    })

  it("labels its items after another column of its table", () => {
    expect(() => listTool({ labelAfter: "id" })).not.toThrow()
    expect(() => listTool({ labelAfter: "missing" })).toThrow()
  })

  it("never has two parts with the same key", () => {
    expect(() =>
      listTool({
        fields: [
          { key: "name", label: "Name", type: "text" },
          { key: "name", label: "Picture", type: "drawing" },
        ],
      })
    ).toThrow()
  })
})
