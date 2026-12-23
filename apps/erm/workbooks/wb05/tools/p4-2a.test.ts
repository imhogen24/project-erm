import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { fileContentFor, fileLinkFor } from "@imhogen/engine/files/files"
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
import { conceptSynthesisStart } from "@/server/design/concept-synthesis"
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

async function uploaded(name: string, type: string) {
  const key = `key-${crypto.randomUUID()}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, $3, $4, $5) RETURNING id",
    [key, name, type, ae, projectId]
  )

  return { id: rows[0]!.id, ref: fileReference(rows[0]!.id), key }
}

async function drawn(prefix: string) {
  const scene = await uploaded(`${prefix}.excalidraw.json`, "application/json")
  const image = await uploaded(`${prefix}.png`, "image/png")

  return {
    scene: scene.ref,
    image: image.ref,
    keys: { scene: scene.key, image: image.key },
  }
}

function matrixWith(options: JsonObject[]) {
  return functions.map((each, index) => ({
    name: each.name,
    options: index === 1 ? options : [{ name: `${each.name} A` }],
  }))
}

async function unblocked(withP41b = true) {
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
    "P3b.3",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("P3b.1", { functions })
  await addRecord("P4.1a", {
    matrix: matrixWith([
      { name: "Slice Thickness A", picture: await drawn("p41a-a") },
      { name: "Slice Thickness B", picture: await drawn("p41a-b") },
    ]),
  })

  if (withP41b) {
    await addRecord("P4.1b")
  }
}

function synthesisValue(pickForRow2: string, picture?: JsonObject): JsonObject {
  const rows: JsonObject[] = functions.map((f) => ({ name: f.name }))

  const cells: JsonObject[] = functions.map((_, index): JsonObject => {
    const pick =
      index === 1 ? pickForRow2 : `${index + 1}A ${functions[index]!.name} A`

    if (index === 1 && picture) {
      // SAFETY: test drawing values are created as { scene, image } strings above.
      const drawing = picture as { scene: string; image: string }
      const pictureValue = { scene: drawing.scene, image: drawing.image }

      return {
        pick,
        picture: pictureValue,
        copiedFrom: {
          pick: pickForRow2,
          scene: drawing.scene,
          image: drawing.image,
        },
      }
    }

    const cell: JsonObject = { pick }

    return cell
  })

  return {
    rows,
    concepts: [{ cells }],
    remarks: functions.map(() => ""),
  }
}

async function draft(values: JsonObject, after?: { updatedAt: Date }) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P4.2a",
      cycle: 1,
      values,
      expectedUpdatedAt: after?.updatedAt,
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
  ae = await addPerson("Kojo Antwi", ["AE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P4.2a concept synthesis (main functions)", () => {
  it("opens on Tier 1, outside any folder, once P4.1b locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P4.2a"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P4.1b")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P4.2a")?.folder).toBe(
      undefined
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write it, the HE approve it, the LE and CR read it, and no one else", async () => {
    expect(await can(database, ae, projectId, "P4.2a", "write")).toBe(true)
    expect(await can(database, he, projectId, "P4.2a", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kwame Boateng", "LE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])
      expect(await can(database, reader, projectId, "P4.2a", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P4.2a", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Ama Adjei", "LD"],
    ] as const) {
      const outsider = await addPerson(name, [role])
      expect(await can(database, outsider, projectId, "P4.2a", "read")).toBe(
        false
      )
    }
  })

  it("starts on one row per P3b.1 function in FID order with Concept A empty", async () => {
    const start = await conceptSynthesisStart(database, projectId)
    // SAFETY: test asserts the known P4.2a payload shape returned by the server.
    const synthesis = start.synthesis as JsonObject
    // SAFETY: test asserts the known P4.2a payload shape returned by the server.
    const rows = synthesis.rows as JsonObject[]
    // SAFETY: test asserts the known P4.2a payload shape returned by the server.
    const concepts = synthesis.concepts as JsonObject[]

    expect(rows).toHaveLength(14)
    expect(rows[0]).toEqual({ name: "Position Meat" })
    expect(rows[13]).toEqual({ name: "Disconnect Electric Power" })
    expect(concepts).toHaveLength(1)

    // SAFETY: test asserts the known concept cell shape.
    const cells = concepts[0]!.cells as JsonObject[]

    expect(cells).toHaveLength(14)
  })

  it("saves picks and a concept picture", async () => {
    const picture = await drawn("concept-a")

    const saved = await draft({
      synthesis: synthesisValue("2A Slice Thickness A", picture),
    })

    // SAFETY: test asserts the known saved payload shape.
    const synthesis = saved.payload.synthesis as JsonObject
    // SAFETY: test asserts the known saved payload shape.
    const concepts = synthesis.concepts as JsonObject[]
    // SAFETY: test asserts the known concept cell shape.
    const cells = concepts[0]!.cells as JsonObject[]
    const cell = cells[1]!

    expect(cell.pick).toBe("2A Slice Thickness A")
    expect(cell.picture).toEqual({ scene: picture.scene, image: picture.image })
  })

  it("does not change P4.1a when a concept picture is edited", async () => {
    const picture = await drawn("concept-a")
    const edited = await drawn("edited")

    const record = await draft({
      synthesis: synthesisValue("2A Slice Thickness A", picture),
    })

    // Save an edited picture (new uploaded files) for the concept.
    await draft(
      { synthesis: synthesisValue("2A Slice Thickness A", edited) },
      record
    )

    const p41aRecord = await database.pool.query<{ payload: JsonObject }>(
      "SELECT payload FROM tool_records WHERE project_id = $1 AND tool_id = 'P4.1a' AND state = 'locked'",
      [projectId]
    )

    // SAFETY: test reads the seeded/locked P4.1a payload shape.
    const matrix = p41aRecord.rows[0]!.payload.matrix as JsonObject[]
    // SAFETY: test reads the seeded P4.1a option shape.
    const options = matrix[1]!.options as JsonObject[]
    // SAFETY: test reads the seeded P4.1a option shape.
    const option = options[0]!
    // SAFETY: test reads the seeded P4.1a drawing shape.
    const p41aPicture = option.picture as { scene: string; image: string }

    expect(p41aPicture.scene).not.toBe(edited.scene)
    expect(p41aPicture.image).not.toBe(edited.image)
  })

  it("refuses to submit when a concept is missing a pick, naming concept and function", async () => {
    const bad = synthesisValue("2A Slice Thickness A")
    // SAFETY: test mutates the known concept-grid payload shape.
    const concepts = bad.concepts as JsonObject[]
    // SAFETY: test mutates the known concept-grid payload shape.
    const cells = concepts[0]!.cells as JsonObject[]

    cells[2] = {}

    const record = await draft({ synthesis: bad })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "synthesis",
        message: "Concept A, 3 · Start Machine: pick a principle or organ",
      }),
    ])
  })

  it("refuses to submit with no concepts", async () => {
    const record = await draft({
      synthesis: {
        rows: functions.map((f) => ({ name: f.name })),
        concepts: [],
        remarks: functions.map(() => ""),
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "synthesis",
        message: "Add at least one concept",
      }),
    ])
  })

  it("tells the HE on submit, who writes review comments and approves to lock", async () => {
    const record = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: {
        recordId: (
          await draft({ synthesis: synthesisValue("2A Slice Thickness A") })
        ).id,
      },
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
        toolId: "P4.2a",
        cycle: 1,
        values: {
          synthesis: synthesisValue("2A Slice Thickness A"),
          reviewComments: "Concept A is feasible",
        },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Concept A is feasible")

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
          await draft({ synthesis: synthesisValue("2A Slice Thickness A") })
        ).id,
      },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id, reason: "Complete every function pick" },
    })

    expect(back.state).toBe("draft")
  })

  it("opens a copied concept picture for a reader", async () => {
    const picture = await drawn("concept-a")

    const record = await draft({
      synthesis: synthesisValue("2A Slice Thickness A", picture),
    })

    const le = await addPerson("Kwame Boateng", ["LE"])

    await expect(
      fileLinkFor(database, le, record.id, picture.image, fakeStorage)
    ).resolves.toBe(`https://signed.example/${picture.keys.image}`)

    const scene = await fileContentFor(
      database,
      le,
      record.id,
      picture.scene,
      fakeStorage
    )

    expect(scene.bytes.toString()).toBe(picture.keys.scene)
  })

  it("renders a concept grid in the PDF with picks and pictures", async () => {
    const picture = await drawn("concept-a")
    const value = synthesisValue("2A Slice Thickness A", picture)
    const [section] = sectionsOf(p42a, { synthesis: value })

    expect(section).toMatchObject({
      kind: "conceptGrid",
      title: "Concept Synthesis (Main Functions)",
    })

    if (section?.kind === "conceptGrid") {
      expect(section.concepts).toEqual(["Concept A"])
      expect(section.rows[1]!.cells[0]!.pick).toBe("2A Slice Thickness A")
      expect(section.rows[1]!.cells[0]!.image).toBe(
        picture.image.slice("file:".length)
      )
    }

    const record = await draft({ synthesis: value })

    const { content } = await recordContent(
      database,
      ae,
      record.id,
      fakeStorage
    )

    const drawnSection = content.sections.find(
      (each) => each.kind === "conceptGrid"
    )

    expect(
      drawnSection?.kind === "conceptGrid" &&
        drawnSection.rows[1]!.cells[0]!.png
    ).toEqual(Buffer.from(picture.keys.image))
  })
})
