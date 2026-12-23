import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { emptyDrawing } from "@imhogen/engine/fields/drawing-value"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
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

const synthesis1 = "Synthesis 1 · Concept A"

// P4.4a as it locked: drawn, or marked Not required.
function topology(skipped = false): JsonObject {
  return skipped
    ? { synthesis: synthesis1, notRequired: true, reason: "Not needed" }
    : { synthesis: synthesis1 }
}

// Everything before P4.4b, with P4.4a locked unless `withP44a` is false.
async function unblocked(withP44a = true, skipped = false) {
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withP44a) {
    await addRecord("P4.4a", topology(skipped))
  }
}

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
    scene: await uploaded("icons.excalidraw.json", "application/json"),
    image: await uploaded("icons.png", "image/png"),
  }
}

const key = [
  "A = Slice Thickness",
  "B = Switch",
  "C = Feed Blade to Meat",
  "D = Blade",
].join("\n")

async function draft(values: JsonObject) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P4.4b",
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
  const record = await draft({ key, topology: await drawn() })

  return submitRecord({
    ctx: { database, actor: ae, transport },
    input: { recordId: record.id },
  })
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

describe("P4.4b Topology in Iconic Representation", () => {
  it("opens on Tier 1, outside any folder, once P4.4a locks, drawn or not required, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P4.4b"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P4.4a", topology())

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P4.4b")?.folder).toBe(
      undefined
    )

    projectId = await addProject()
    await unblocked(true, true)

    expect(await open()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write it, the HE approve it, the LE, LD and CR read it, and no one else", async () => {
    expect(await can(database, ae, projectId, "P4.4b", "write")).toBe(true)
    expect(await can(database, he, projectId, "P4.4b", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kwame Boateng", "LE"],
      ["Ama Adjei", "LD"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])
      expect(await can(database, reader, projectId, "P4.4b", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P4.4b", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
    ] as const) {
      const outsider = await addPerson(name, [role])
      expect(await can(database, outsider, projectId, "P4.4b", "read")).toBe(
        false
      )
    }
  })

  it("shows P4.4a's synthesis as the concept and reads TOP-1 as its TOPID", async () => {
    const record = await submitted()

    expect(record.payload.concept).toBe(synthesis1)
    expect(
      (await systemValuesOf(database, projectId, "P4.4b", null)).topid
    ).toBe("TOP-1")
  })

  it("refuses a submit without a key or with an empty canvas, saying which", async () => {
    const empty = await draft({})

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: empty.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "key", message: "Required" }),
      expect.objectContaining({ field: "topology", message: emptyDrawing }),
    ])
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
        toolId: "P4.4b",
        cycle: 1,
        values: {
          key: shown.payload.key!,
          topology: shown.payload.topology!,
          reviewComments: "Clear icons and key",
        },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Clear icons and key")

    expect(
      (
        await approveRecord({
          ctx: { database, actor: he, transport },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("locked")
  })

  it("lets the HE send it back to the AE", async () => {
    const record = await submitted()

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id, reason: "Add the motor to the key" },
    })

    expect(back.state).toBe("draft")
  })

  it("puts the concept, TOPID and key in the PDF, then the canvas", () => {
    const image = "file:00000000-0000-4000-8000-000000000001"

    const sections = sectionsOf(p44b, {
      concept: synthesis1,
      topid: "TOP-1",
      key,
      topology: { scene: image, image },
    })

    expect(sections.map((each) => each.kind)).toEqual([
      "rows",
      "drawing",
      "rows",
    ])
    expect(sections[0]).toMatchObject({
      rows: [
        { label: "Concept", value: synthesis1 },
        { label: "TOPID", value: "TOP-1" },
        { label: "Key", value: key },
      ],
    })
  })
})
