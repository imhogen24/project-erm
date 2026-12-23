import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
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

const p5b1Groups = [
  "Meat Holding Assembly",
  "Slice Thickness Adjustment Assembly",
  "Safety Assembly",
  "Frame Assembly",
]

async function unblocked(withP5b2 = true) {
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
    "P5a.2",
    "P5a.3",
    "P5a.4",
    "P5a.5",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  await addRecord("P5b.1", {
    groups: p5b1Groups.map((constructionalGroup) => ({
      constructionalGroup,
      definitiveConstructionalStructure: "",
    })),
  })

  if (withP5b2) {
    await addRecord("P5b.2", { parts: [] })
  }
}

function partsTable(): TableField {
  const field = p61.fields.find(
    (each) => each.type === "table" && each.key === "parts"
  )

  if (field?.type !== "table") {
    throw new Error("P6.1 has no parts table")
  }

  return field
}

function sampleParts() {
  // SAFETY: literal matches the P6.1 parts table shape for tests.
  return [
    {
      partName: "Base Frame",
      belongingSubAssembly: "Frame Assembly",
      subAssemblyLevel: "Level 0",
      revision: "",
      comments: "",
    },
    {
      partName: "Guide Rail (2x)",
      belongingSubAssembly: "Slice Thickness Adjustment Assembly",
      subAssemblyLevel: "Level 1",
      revision: "A",
      comments: "Stainless",
    },
  ] as JsonObject[]
}

async function draft(parts: JsonObject[]) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P6.1",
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

describe("P6.1 CAD part list & master BOM", () => {
  it("opens on Tier 1 once P5b.2 locks, never on Tier 3, and is not in a folder", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P6.1"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P5b.2", { parts: [] })

    expect(await open()).toHaveLength(1)
    expect(
      wb05.tools.find((each) => each.tool === "P6.1")?.folder
    ).toBeUndefined()

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("uses P5b.1 constructional groups as sub-assembly options and fixed levels", () => {
    const table = partsTable()

    const subAssembly = table.columns.find(
      (column) => column.key === "belongingSubAssembly"
    )

    const level = table.columns.find(
      (column) => column.key === "subAssemblyLevel"
    )

    expect(subAssembly).toMatchObject({
      type: "select",
      required: true,
      options: [],
      optionsFrom: {
        tool: "P5b.1",
        field: "groups",
        column: "constructionalGroup",
      },
    })

    expect(level).toMatchObject({
      type: "select",
      required: true,
      options: ["Level 0", "Level 1", "Level 2", "Level 3", "Level 4"],
    })

    expect(table.startsWithRow).toBe(true)
  })

  it("lets the AE write it, the HE approve it, the PM, LE, LD, QA and CR read it, and no one else see it", async () => {
    const pm = await addPerson("Project Manager", ["PM"])
    const le = await addPerson("Lead Engineer", ["LE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const qa = await addPerson("QA Officer", ["QA"])
    const cr = await addPerson("CR Checker", ["CR"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "P6.1", "write")).toBe(true)
    expect(await can(database, ae, projectId, "P6.1", "approve")).toBe(false)

    expect(await can(database, he, projectId, "P6.1", "approve")).toBe(true)
    expect(await can(database, he, projectId, "P6.1", "write")).toBe(false)

    for (const reader of [pm, le, ld, qa, cr]) {
      expect(await can(database, reader, projectId, "P6.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P6.1", "write")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "P6.1", "approve")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "P6.1", "read")).toBe(false)
  })

  it("refuses submit when required fields are missing, naming the SN/row", async () => {
    const record = await draft([
      {
        partName: "",
        revision: "",
        comments: "",
      },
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
          column: "partName",
          message: "SN 1: Required",
        }),
        expect.objectContaining({
          field: "parts",
          row: 0,
          column: "belongingSubAssembly",
          message: "SN 1: Required",
        }),
        expect.objectContaining({
          field: "parts",
          row: 0,
          column: "subAssemblyLevel",
          message: "SN 1: Required",
        }),
      ])
    )
  })

  it("submits, lets the HE write review notes, approve, or send it back, and tells the HE on submit", async () => {
    const record = await draft(sampleParts())

    const submitted = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")

    const notes = await listNotifications(database, he)
    expect(notes.some((note) => note.kind === "approval_needed")).toBe(true)

    const sentBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, reason: "Add revision numbers." },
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
        toolId: "P6.1",
        cycle: 1,
        values: {
          parts: sampleParts(),
          reviewNotes: "BOM is complete.",
        },
        expectedUpdatedAt: resubmitted.updatedAt,
      },
    })

    const approved = await approveRecord({
      ctx: { database, actor: he },
      input: { recordId: withNotes.id },
    })

    expect(approved.state).toBe("locked")
    expect(approved.payload.reviewNotes).toBe("BOM is complete.")
  })

  it("shows the parts table and review notes in the PDF", async () => {
    const sections = sectionsOf(p61, {
      parts: sampleParts(),
      reviewNotes: "Clear.",
    })

    const table = sections.find((section) => section.kind === "table")
    const review = sections.at(-1)

    expect(table?.kind).toBe("table")

    if (table?.kind === "table") {
      expect(table.rows[0]).toEqual([
        "1",
        "Base Frame",
        "Frame Assembly",
        "Level 0",
        "—",
        "—",
      ])
      expect(table.rows[1]).toEqual([
        "2",
        "Guide Rail (2x)",
        "Slice Thickness Adjustment Assembly",
        "Level 1",
        "A",
        "Stainless",
      ])
    }

    expect(review?.kind).toBe("rows")

    if (review?.kind === "rows") {
      expect(review.rows).toEqual([{ label: "Review Notes", value: "Clear." }])
    }
  })
})
