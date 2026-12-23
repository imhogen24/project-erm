import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { emptyDrawing } from "@imhogen/engine/fields/drawing-value"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { shownFields } from "@imhogen/engine/fields/skippable"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { firstFree, liveOptionsOf } from "@imhogen/engine/records/options-from"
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

// P4.3 as it locked: P4.2a's three syntheses and one the AE added, with
// the one at `selected` marked Selected.
function evaluation(selected = 0): JsonObject {
  return {
    evaluation: {
      groups: [true, true, true, false].map((source, index) => ({
        ...(source && { source: true }),
        scores: [{ knowledge: 0.8, confidence: 0.8 }],
        decision: index === selected ? "Selected" : "Not Selected",
        remarks: "Reasoning",
      })),
    },
  }
}

// Everything before P4.4a, with P4.3 locked unless `withP43` is false.
async function unblocked(withP43 = true, selected = 0) {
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withP43) {
    await addRecord("P4.3", evaluation(selected))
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
    scene: await uploaded("topology.excalidraw.json", "application/json"),
    image: await uploaded("topology.png", "image/png"),
  }
}

const synthesis1 = "Synthesis 1 · Concept A"

// `after` is the record as last saved, when it is saved again.
async function draft(values: JsonObject, after?: { updatedAt: Date }) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P4.4a",
      cycle: 1,
      values: { synthesis: synthesis1, ...values },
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

async function submitted(values: JsonObject, after?: { updatedAt: Date }) {
  return submitRecord({
    ctx: { database, actor: ae, transport },
    input: { recordId: (await draft(values, after)).id },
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

describe("P4.4a Topology in Principles", () => {
  it("opens on Tier 1, outside any folder, once P4.3 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P4.4a"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P4.3", evaluation())

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P4.4a")?.folder).toBe(
      undefined
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write it, the HE approve it, the LE and CR read it, and no one else", async () => {
    expect(await can(database, ae, projectId, "P4.4a", "write")).toBe(true)
    expect(await can(database, he, projectId, "P4.4a", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kwame Boateng", "LE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])
      expect(await can(database, reader, projectId, "P4.4a", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P4.4a", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Ama Adjei", "LD"],
    ] as const) {
      const outsider = await addPerson(name, [role])
      expect(await can(database, outsider, projectId, "P4.4a", "read")).toBe(
        false
      )
    }
  })

  it("offers P4.3's syntheses, added ones too, and starts on the Selected one", async () => {
    const live = await liveOptionsOf(database, projectId, "P4.4a", null)

    expect(live.get("synthesis")).toMatchObject({
      options: [
        synthesis1,
        "Synthesis 2 · Concept B",
        "Synthesis 3 · Concept C",
        "Synthesis 4",
      ],
      start: synthesis1,
    })
    expect(firstFree(live)).toEqual({ synthesis: synthesis1 })

    await resetTestData(database)
    await restoreSystemPerson(database)
    projectId = await addProject()
    ae = await addPerson("Kojo Antwi", ["AE"])
    await unblocked(true, 3)

    expect(
      firstFree(await liveOptionsOf(database, projectId, "P4.4a", null))
    ).toEqual({ synthesis: "Synthesis 4" })
  })

  it("reads TIP-1 as its TIPID", async () => {
    expect(
      (await systemValuesOf(database, projectId, "P4.4a", null)).tipid
    ).toBe("TIP-1")
  })

  it("refuses a submit with an empty canvas, and takes a drawn one", async () => {
    const empty = await draft({})

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: empty.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "topology", message: emptyDrawing }),
    ])

    expect((await submitted({ topology: await drawn() }, empty)).state).toBe(
      "submitted"
    )
  })

  it("refuses a synthesis that is not one of P4.3's", async () => {
    const record = await draft({
      synthesis: "Synthesis 9",
      topology: await drawn(),
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "synthesis",
        message: "Synthesis 9 is not one of the options",
      }),
    ])
  })

  it("marked Not required, asks for the reason instead of the canvas, and keeps the drawing", async () => {
    const topology = await drawn()

    const unexplained = await draft({ notRequired: true, topology })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: unexplained.id },
        })
      )
    ).toEqual([
      expect.objectContaining({ field: "reason", message: "Required" }),
    ])

    const explained = await draft(
      {
        notRequired: true,
        reason: "The concept reuses the topology of the existing slicer",
        topology,
      },
      unexplained
    )

    expect(explained.payload.topology).toEqual(topology)

    const skipped = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: explained.id },
    })

    expect(skipped.state).toBe("submitted")
  })

  it("shows the reason only while Not required is on, and the canvas only while it is off", () => {
    const keys = (values: JsonObject) =>
      shownFields(p44a, values).map((each) => each.key)

    expect(keys({})).toEqual([
      "tipid",
      "synthesis",
      "notRequired",
      "topology",
      "reviewComments",
    ])

    expect(keys({ notRequired: true })).toEqual([
      "tipid",
      "synthesis",
      "notRequired",
      "reason",
      "reviewComments",
    ])

    expect(
      shownFields(p44a, { notRequired: true }).find(
        (each) => each.key === "reason"
      )?.required
    ).toBe(true)
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock", async () => {
    const record = await submitted({ topology: await drawn() })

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
        toolId: "P4.4a",
        cycle: 1,
        values: {
          ...shown.payload,
          reviewComments: "Organs are placed sensibly",
        },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Organs are placed sensibly")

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
    const record = await submitted({
      notRequired: true,
      reason: "Not needed",
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id, reason: "Sketch the topology after all" },
    })

    expect(back.state).toBe("draft")
  })

  it("puts the concept, TIPID and canvas in the PDF, or Not required with the reason", () => {
    const image = "file:00000000-0000-4000-8000-000000000001"

    const drawnSections = sectionsOf(p44a, {
      tipid: "TIP-1",
      synthesis: synthesis1,
      topology: { scene: image, image },
    })

    expect(drawnSections.map((each) => each.kind)).toEqual([
      "rows",
      "drawing",
      "rows",
    ])
    expect(drawnSections[0]).toMatchObject({
      rows: [
        { label: "TIPID", value: "TIP-1" },
        { label: "SYNTHESIS No", value: synthesis1 },
      ],
    })

    const skipped = sectionsOf(p44a, {
      tipid: "TIP-1",
      synthesis: synthesis1,
      notRequired: true,
      reason: "Not needed on this project",
      topology: { scene: image, image },
    })

    expect(skipped.map((each) => each.kind)).not.toContain("drawing")
    expect(skipped[0]).toMatchObject({
      rows: [
        { label: "TIPID", value: "TIP-1" },
        { label: "SYNTHESIS No", value: synthesis1 },
        { label: "Not required", value: "Yes" },
        { label: "Reason", value: "Not needed on this project" },
      ],
    })
  })
})
