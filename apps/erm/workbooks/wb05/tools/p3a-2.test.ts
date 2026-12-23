import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { drawingOf } from "@imhogen/ui/lib/diagrams"
import { rowPickOptions, withoutRow } from "@imhogen/engine/fields/row-options"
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
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { p22 } from "./p2-2"
import { p3a1, operatorGroups } from "./p3a-1"
import { p3a2, operatorCodes } from "./p3a-2"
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

// Workbook 5 keeps its real order, so P3a.2 waits for P3a.1.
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

// Everything before P3a.2, with P3a.1 locked unless `withDiagram` is
// false.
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withDiagram) {
    await addRecord("P3a.1")
  }
}

async function openProcess() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P3a.2"
  )
}

function field(key: string) {
  const found = p3a2.fields.find((each) => each.key === key)

  if (!found) {
    throw new Error(`${key} is not a field`)
  }

  return found
}

function flow() {
  const found = field("flow")

  if (found.type !== "diagram") {
    throw new Error("flow is not a diagram")
  }

  return found
}

function operations() {
  const found = field("operations")

  if (found.type !== "table") {
    throw new Error("operations is not a table")
  }

  return found
}

// The sample's meat slicer, as the LE fills it in: seven stages in order.
function stages(): JsonObject[] {
  return [
    ["Load Meat", "HuS"],
    ["Set Slice Thickness", "HuS, IS"],
    ["Start Machine", "HuS, TS"],
    ["Feed Meat", "TS"],
    ["Slice Meat", "TS"],
    ["Collect Slices", "HuS, Env"],
    ["Stop Machine", "HuS, TS"],
  ].map(([stage, operators], index, all) => ({
    stage: stage!,
    upstream: index === 0 ? "-" : String(index),
    downstream: index === all.length - 1 ? "-" : String(index + 2),
    operators: operators!,
    action: `The operator does: ${stage}`,
    principles: "Shearing, rotary cutting",
    effects: "The meat moves on to the next stage",
  }))
}

function ready(): JsonObject {
  return { operations: stages() }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P3a.2",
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

describe("P3a.2 technical operations process", () => {
  it("opens on Tier 1 once P3a.1 locks, and never on Tier 3", async () => {
    projectId = await addProject()
    await unblocked(false)

    expect(await openProcess()).toEqual([])

    await addRecord("P3a.1")

    expect(await openProcess()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openProcess()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the AE and CR read it, and no one else", async () => {
    expect(await can(database, le, projectId, "P3a.2", "write")).toBe(true)
    expect(await can(database, he, projectId, "P3a.2", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kojo Antwi", "AE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P3a.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P3a.2", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Esi Quaye", "QA"],
      ["Kofi Mensah", "FO"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P3a.2", "read")).toBe(
        false
      )
    }
  })

  it("lays out the sheet's operations table, opening on one stage", () => {
    const table = operations()

    expect(table.startsWithRow).toBe(true)
    expect(table.columns.map((each) => each.label)).toEqual([
      "SID",
      "Process Stage",
      "Upstream (SID)",
      "Downstream (SID)",
      "Operator(s)",
      "Operator Action Description",
      "Technological Principles",
      "Effects On operands",
    ])
    expect(table.columns[0]!.numbered).toBe(true)

    const operators = table.columns.find((each) => each.key === "operators")

    expect(operators?.type === "select" && operators.multiple).toBe(true)
    expect(operators?.type === "select" && operators.options).toEqual(
      operatorCodes.map(([code]) => code)
    )
    expect(operatorCodes.map(([, name]) => name)).toEqual(
      operatorGroups.map(([, label]) => label)
    )
  })

  it("offers each stage none or another stage by its SID", () => {
    const upstream = operations().columns.find(
      (each) => each.key === "upstream"
    )!

    expect(rowPickOptions(upstream, 1, 3)).toEqual(["-", "1", "3"])
  })

  it("draws the sample's flow 1 to 7 with each stage's operators", () => {
    const drawing = drawingOf(p3a2.fields, flow(), ready())

    expect(drawing.kind).toBe("operationsFlow")

    if (drawing.kind !== "operationsFlow") {
      return
    }

    expect(
      drawing.stages.map(({ sid, stage, operators, downstream }) => [
        sid,
        stage,
        operators,
        downstream ?? null,
      ])
    ).toEqual([
      ["1", "Load Meat", ["HuS"], "2"],
      ["2", "Set Slice Thickness", ["HuS", "IS"], "3"],
      ["3", "Start Machine", ["HuS", "TS"], "4"],
      ["4", "Feed Meat", ["TS"], "5"],
      ["5", "Slice Meat", ["TS"], "6"],
      ["6", "Collect Slices", ["HuS", "Env"], "7"],
      ["7", "Stop Machine", ["HuS", "TS"], null],
    ])
    expect(drawing.stages.map((each) => each.starts)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ])
    expect(drawing.stages.at(-1)?.ends).toBe(true)
  })

  it("draws an empty record as one empty stage that starts and ends the flow", () => {
    expect(drawingOf(p3a2.fields, flow(), { operations: [{}] })).toEqual({
      kind: "operationsFlow",
      stages: [
        { sid: "1", stage: "", operators: [], starts: true, ends: true },
      ],
    })
  })

  it("renumbers the stages when one is removed and keeps the links right", () => {
    // Removing stage 3, Start Machine.
    const left = withoutRow(operations().columns, stages(), 2)

    expect(left.map((each) => [each.upstream, each.downstream])).toEqual([
      ["-", "2"],
      ["1", ""],
      ["", "4"],
      ["3", "5"],
      ["4", "6"],
      ["5", "-"],
    ])
  })

  it("puts the flow in the tool's PDF", () => {
    expect(sectionsOf(p3a2, ready())).toContainEqual({
      kind: "diagram",
      title: "Operations flow",
      drawing: drawingOf(p3a2.fields, flow(), ready()),
    })
  })

  it("refuses a stage missing a cell, and says which stage", async () => {
    const [first, second] = stages()

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: {
          recordId: (
            await draft({
              operations: [
                { ...first!, operators: "", effects: "" },
                { ...second!, stage: "", downstream: "-" },
              ],
            })
          ).id,
        },
      })
    )

    expect(
      said.map(({ field: key, row, column }) => [key, row, column])
    ).toEqual(
      expect.arrayContaining([
        ["operations", 0, "operators"],
        ["operations", 0, "effects"],
        ["operations", 1, "stage"],
      ])
    )
    expect(said).toHaveLength(3)
  })

  it("refuses a stage naming itself as its upstream or downstream", async () => {
    const [first, second] = stages()

    for (const named of [
      { ...second!, downstream: "2" },
      { ...second!, upstream: "2", downstream: "-" },
    ]) {
      const said = await refusal(draft({ operations: [first!, named] }))

      expect(said.map(({ row }) => row)).toEqual([1])
    }
  })

  it("refuses an operator that is not one of the five codes", async () => {
    const [first] = stages()

    expect(
      await refusal(draft({ operations: [{ ...first!, operators: "Robot" }] }))
    ).not.toEqual([])
  })

  it("refuses a flow it was given to store", async () => {
    expect(
      await refusal(draft({ ...ready(), flow: "drawn by hand" }))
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
        toolId: "P3a.2",
        cycle: 1,
        values: { ...ready(), reviewComments: "Add a cleaning stage" },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Add a cleaning stage")

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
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
        reason: "Name the operators of the feeding stage",
      },
    })

    expect(back.state).toBe("draft")
  })
})

describe("an operations flow diagram", () => {
  const base = {
    id: "X9.8",
    name: "Test",
    workbook: "wb05",
    tier: 1,
  } as const

  const pick = (key: string) => ({
    key,
    label: key,
    type: "select" as const,
    options: ["-"],
    optionsFromRows: { prefix: "" },
  })

  type FieldInput = Parameters<typeof defineTool>[0]["fields"][number]

  const stagesTable = {
    key: "stages",
    label: "Stages",
    type: "table" as const,
    columns: [
      { key: "sid", label: "SID", type: "text" as const, numbered: true },
      { key: "stage", label: "Stage", type: "text" as const },
      pick("upstream"),
      pick("downstream"),
      {
        key: "operators",
        label: "Operators",
        type: "select" as const,
        multiple: true,
        options: ["HuS"],
      },
    ],
  } satisfies FieldInput

  const picture = {
    key: "picture",
    label: "Picture",
    type: "diagram" as const,
    kind: "operationsFlow" as const,
    from: { stages: "stages" },
  }

  it("is drawn from a table with the columns it reads", () => {
    expect(() =>
      defineTool({ ...base, fields: [stagesTable, picture] })
    ).not.toThrow()
  })

  it("refuses a table without them", () => {
    expect(() =>
      defineTool({
        ...base,
        fields: [
          {
            ...stagesTable,
            columns: stagesTable.columns.filter(
              (each) => each.key !== "downstream"
            ),
          },
          picture,
        ],
      })
    ).toThrow()
    expect(() =>
      defineTool({
        ...base,
        fields: [stagesTable, { ...picture, from: { stages: "nothing" } }],
      })
    ).toThrow()
  })
})
