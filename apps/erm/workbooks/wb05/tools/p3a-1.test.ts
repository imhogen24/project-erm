import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { drawingOf } from "@imhogen/ui/lib/diagrams"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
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
import {
  defineTool,
  type DiagramField,
} from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { p22 } from "./p2-2"
import { p3a1, operandTypes, operatorGroups } from "./p3a-1"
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
  wb05: ["P1.1", "P1.2", "P1.3", "P1.4", "P1.5", "P1.6", "P2.1"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so P3a.1 waits for P2.2.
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

// Everything before P3a.1, with P2.2 locked unless `withPlan` is false.
async function unblocked(withPlan = true) {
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withPlan) {
    await addRecord("P2.2")
  }
}

async function openDiagram() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P3a.1"
  )
}

function field(key: string) {
  const found = p3a1.fields.find((each) => each.key === key)

  if (!found) {
    throw new Error(`${key} is not a field`)
  }

  return found
}

function diagram() {
  const found = field("diagram")

  if (found.type !== "diagram") {
    throw new Error("diagram is not a diagram")
  }

  return found
}

// The sample's meat slicer, as the LE fills it in.
function ready() {
  // Four rows, as the table starts, two of them empty.
  const operators: JsonObject[] = [
    {
      humanSystem: "Butcher",
      technicalSystem: "Freezer",
      environment: "Kitchen",
      informationSystem: "Slice thickness setting",
      managementSystem: "Food safety rules",
    },
    { humanSystem: "Cleaner", technicalSystem: "Worktable" },
    {},
    {},
  ]

  return {
    operators,
    transformationProcess: "Transform Fresh Meat into slices of Meat",
    inputOperands: [
      { type: "M", operand: "Fresh Meat" },
      { type: "E", operand: "Electricity" },
    ],
    outputOperands: [{ operand: "Sliced Meat", type: "M" }],
    notes: [
      {
        noteTitle: "Hygiene",
        noteDescription: "Every surface the meat touches is washable",
      },
    ],
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P3a.1",
      cycle: 1,
      values,
    },
  })
}

async function submitted() {
  return submitRecord({
    ctx: { database, actor: le, transport },
    input: { recordId: (await draft()).id },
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
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P3a.1 transformation process diagram", () => {
  it("opens on Tier 1 once P2.2 locks, and never on Tier 3", async () => {
    projectId = await addProject()
    await unblocked(false)

    expect(await openDiagram()).toEqual([])

    await addRecord("P2.2")

    expect(await openDiagram()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openDiagram()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the client, PM, AE and CR read it, and no one else", async () => {
    expect(await can(database, le, projectId, "P3a.1", "write")).toBe(true)
    expect(await can(database, he, projectId, "P3a.1", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Kojo Antwi", "AE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P3a.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P3a.1", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Esi Quaye", "QA"],
      ["Kofi Mensah", "FO"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P3a.1", "read")).toBe(
        false
      )
    }
  })

  it("lays out the sheet's tables", () => {
    const operators = field("operators")
    const inputs = field("inputOperands")
    const outputs = field("outputOperands")
    const notes = field("notes")

    expect(operators.type === "table" && operators.startsWithRow).toBe(4)
    expect(
      operators.type === "table" && operators.columns.map((each) => each.label)
    ).toEqual(operatorGroups.map(([, label]) => label))
    expect(
      inputs.type === "table" && inputs.columns.map((each) => each.key)
    ).toEqual(["operand", "type"])
    expect(
      outputs.type === "table" && outputs.columns.map((each) => each.key)
    ).toEqual(["operand", "type"])
    expect(operandTypes).toEqual(["M", "E", "I", "L"])
    expect(
      notes.type === "table" && serialOf(notes.columns[0]!.numbered, 2)
    ).toBe("3")
  })

  it("draws the sample's diagram from what the LE types", () => {
    expect(drawingOf(p3a1.fields, diagram(), ready())).toEqual({
      kind: "transformation",
      process: "Transform Fresh Meat into slices of Meat",
      inputs: ["Fresh Meat · M", "Electricity · E"],
      outputs: ["Sliced Meat · M"],
      operators: [
        { group: "Human System", entries: ["Butcher", "Cleaner"] },
        { group: "Technical System", entries: ["Freezer", "Worktable"] },
        { group: "Environment", entries: ["Kitchen"] },
        { group: "Information System", entries: ["Slice thickness setting"] },
        { group: "Management System", entries: ["Food safety rules"] },
      ],
    })
  })

  it("draws an empty record with every operator heading and no operands", () => {
    const drawing = drawingOf(p3a1.fields, diagram(), {})

    if (drawing.kind !== "transformation") {
      throw new Error("not a transformation diagram")
    }

    expect(drawing.process).toBe("")
    expect(drawing.inputs).toEqual([])
    expect(drawing.outputs).toEqual([])
    expect(drawing.operators.map((each) => each.entries)).toEqual(
      operatorGroups.map(() => [])
    )
  })

  it("puts the diagram in the tool's PDF", () => {
    const sections = sectionsOf(p3a1, ready())

    expect(sections).toContainEqual({
      kind: "diagram",
      title: "Transformation Process Diagram",
      drawing: drawingOf(p3a1.fields, diagram(), ready()),
    })
  })

  it("refuses a missing process statement, input, output or operator", async () => {
    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: {
          recordId: (
            await draft({
              operators: [{}, {}, {}, {}],
              transformationProcess: "",
              inputOperands: [{}],
              outputOperands: [{ operand: "Sliced Meat" }],
            })
          ).id,
        },
      })
    )

    expect(
      said.map(({ field: key, row, column }) => [
        key,
        row ?? null,
        column ?? null,
      ])
    ).toEqual(
      expect.arrayContaining([
        ["operators", null, null],
        ["transformationProcess", null, null],
        ["inputOperands", null, null],
        ["outputOperands", 0, "type"],
      ])
    )
    expect(said).toHaveLength(4)
  })

  it("refuses a diagram it was given to store", async () => {
    expect(
      await refusal(draft({ ...ready(), diagram: "drawn by hand" }))
    ).not.toEqual([])
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock it", async () => {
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
        toolId: "P3a.1",
        cycle: 1,
        values: { ...ready(), reviewComments: "Add water as an input" },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Add water as an input")

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
    expect(locked.payload.reviewComments).toBe("Add water as an input")
  })

  it("keeps the LE out of the Review Comments", async () => {
    const saved = await draft({ ...ready(), reviewComments: "Looks fine" })

    expect(saved.payload.reviewComments).toBeUndefined()
  })

  it("lets the HE send it back instead", async () => {
    const record = await submitted()

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: {
        recordId: record.id,
        reason: "Name the operators of the information system",
      },
    })

    expect(back.state).toBe("draft")
  })
})

describe("a diagram field", () => {
  const base = {
    id: "X9.9",
    name: "Test",
    workbook: "wb05",
    tier: 1,
  } as const

  const operandColumns = () => [
    { key: "operand", label: "Operand", type: "text" as const },
    { key: "type", label: "Type", type: "text" as const },
  ]

  const tables = [
    { key: "process", label: "Process", type: "text" as const },
    {
      key: "inputs",
      label: "Inputs",
      type: "table" as const,
      columns: operandColumns(),
    },
    {
      key: "outputs",
      label: "Outputs",
      type: "table" as const,
      columns: operandColumns(),
    },
    {
      key: "operators",
      label: "Operators",
      type: "table" as const,
      columns: [{ key: "human", label: "Human", type: "text" as const }],
    },
  ]

  const picture: Omit<
    Extract<DiagramField, { kind: "transformation" }>,
    "required"
  > = {
    key: "picture",
    label: "Picture",
    type: "diagram",
    kind: "transformation",
    from: {
      process: "process",
      inputs: "inputs",
      outputs: "outputs",
      operators: "operators",
    },
  }

  it("is drawn from a text and three tables of the record", () => {
    expect(() =>
      defineTool({ ...base, fields: [...tables, picture] })
    ).not.toThrow()
  })

  it("refuses sources that are not there or cannot be drawn", () => {
    expect(() =>
      defineTool({
        ...base,
        fields: [
          ...tables,
          { ...picture, from: { ...picture.from, inputs: "process" } },
        ],
      })
    ).toThrow()
    expect(() =>
      defineTool({
        ...base,
        fields: [
          ...tables,
          { ...picture, from: { ...picture.from, process: "nothing" } },
        ],
      })
    ).toThrow()
  })

  it("is never required", () => {
    expect(() =>
      defineTool({
        ...base,
        fields: [...tables, { ...picture, required: true }],
      })
    ).toThrow()
  })
})
