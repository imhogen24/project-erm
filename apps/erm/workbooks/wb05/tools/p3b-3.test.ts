import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  emptyDrawing,
  sceneHasContent,
} from "@imhogen/engine/fields/drawing-value"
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

// Workbook 5 keeps its real order, so P3b.3 waits for P3b.2.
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

// Everything before P3b.3, with P3b.2 locked unless `withEvoked` is false.
async function unblocked(withEvoked = true) {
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withEvoked) {
    await addRecord("P3b.2")
  }
}

// A file the LE uploaded to the project, as the canvas saves it.
async function uploaded(name: string, type: string, on = projectId) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, $3, $4, $5) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, type, le, on]
  )

  return fileReference(rows[0]!.id)
}

// A saved canvas: its scene and its picture.
async function drawn() {
  return {
    scene: await uploaded(
      "function-structure.excalidraw.json",
      "application/json"
    ),
    image: await uploaded("function-structure.png", "image/png"),
  }
}

async function draft(values: JsonObject, after?: { updatedAt: Date }) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P3b.3",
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
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P3b.3 TS function structure diagram", () => {
  it("opens on Tier 1 in the P3b folder once P3b.2 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P3b.3"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P3b.2")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P3b.3")?.folder).toBe("P3b")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the AE, LD and CR read it, and no one else", async () => {
    expect(await can(database, le, projectId, "P3b.3", "write")).toBe(true)
    expect(await can(database, he, projectId, "P3b.3", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kojo Antwi", "AE"],
      ["Ama Adjei", "LD"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P3b.3", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P3b.3", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Esi Quaye", "QA"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P3b.3", "read")).toBe(
        false
      )
    }
  })

  it("holds one required drawing canvas and the HE's Review Comments", () => {
    expect(
      p3b3.fields.map(({ key, type, required }) => ({ key, type, required }))
    ).toEqual([
      { key: "diagram", type: "drawing", required: true },
      { key: "reviewComments", type: "longText", required: false },
    ])
    expect(p3b3.reviewFields).toEqual(["reviewComments"])
  })

  it("saves a canvas as its scene and picture, and saves an empty one as nothing", async () => {
    const diagram = await drawn()

    const saved = await draft({ diagram })

    expect(saved.payload.diagram).toEqual(diagram)
    expect((await draft({ diagram: null }, saved)).payload.diagram).toBeNull()
  })

  it("refuses a drawing that is not two uploaded files", async () => {
    const diagram = await drawn()

    for (const wrong of [
      "a sketch",
      { scene: diagram.scene },
      { ...diagram, image: "https://example.com/sketch.png" },
      { ...diagram, extra: diagram.image },
    ]) {
      expect(await refusal(draft({ diagram: wrong }))).toEqual([
        expect.objectContaining({ field: "diagram" }),
      ])
    }
  })

  it("refuses to submit an empty canvas", async () => {
    const record = await draft({})

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: record.id },
        })
      )
    ).toEqual([{ field: "diagram", message: emptyDrawing }])
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock it", async () => {
    const diagram = await drawn()

    const record = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft({ diagram })).id },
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
        toolId: "P3b.3",
        cycle: 1,
        values: { diagram, reviewComments: "Show the feed-to-blade link" },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Show the feed-to-blade link")
    expect(reviewed.payload.diagram).toEqual(diagram)

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
  })

  it("lets the HE send it back, so the LE can draw again", async () => {
    const record = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft({ diagram: await drawn() })).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: {
        recordId: record.id,
        reason: "Add the motor to the function structure",
      },
    })

    expect(back.state).toBe("draft")

    const redrawn = await drawn()

    expect((await draft({ diagram: redrawn }, back)).payload.diagram).toEqual(
      redrawn
    )
  })

  it("opens the canvas and its picture for a reader, and nothing the record does not hold", async () => {
    const diagram = await drawn()
    const record = await draft({ diagram })
    const ae = await addPerson("Kojo Antwi", ["AE"])

    await expect(
      fileLinkFor(database, ae, record.id, diagram.image, fakeStorage)
    ).resolves.toBe(`https://signed.example/${await keyOf(diagram.image)}`)

    const scene = await fileContentFor(
      database,
      ae,
      record.id,
      diagram.scene,
      fakeStorage
    )

    expect(scene.contentType).toBe("application/json")
    expect(scene.bytes.toString()).toBe(await keyOf(diagram.scene))

    const stray = await uploaded("other.png", "image/png")

    await expect(
      fileContentFor(database, ae, record.id, stray, fakeStorage)
    ).rejects.toBeInstanceOf(FileNotFoundError)

    const outsider = await addPerson("Ama Owusu", ["PM"])

    await expect(
      fileContentFor(database, outsider, record.id, diagram.scene, fakeStorage)
    ).rejects.toBeInstanceOf(FileNotFoundError)
  })

  it("puts the picture in the tool's PDF, and an empty canvas as empty", async () => {
    const diagram = await drawn()

    expect(sectionsOf(p3b3, { diagram })).toContainEqual({
      kind: "drawing",
      title: "TS Function Structure Diagram",
      image: diagram.image.slice("file:".length),
    })
    expect(sectionsOf(p3b3, {})).toContainEqual({
      kind: "drawing",
      title: "TS Function Structure Diagram",
      image: undefined,
    })

    const record = await draft({ diagram })

    const { content } = await recordContent(
      database,
      le,
      record.id,
      fakeStorage
    )

    expect(
      content.sections.find((section) => section.kind === "drawing")
    ).toMatchObject({
      png: Buffer.from(await keyOf(diagram.image)),
    })
  })
})

describe("a drawing field", () => {
  it("is empty while every element is deleted", () => {
    expect(sceneHasContent([])).toBe(false)
    expect(sceneHasContent([{ isDeleted: true }])).toBe(false)
    expect(sceneHasContent([{ isDeleted: true }, { isDeleted: false }])).toBe(
      true
    )
  })

  it("is never filled by the system", () => {
    expect(() =>
      defineTool({
        id: "X1.1",
        name: "Sketch",
        workbook: "wb05",
        fields: [
          {
            key: "sketch",
            label: "Sketch",
            type: "drawing",
            systemFilled: true,
          },
        ],
      })
    ).toThrow()
  })
})
