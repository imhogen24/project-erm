import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { firstWordOf } from "@imhogen/ui/lib/emphasis"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import {
  liveColumnOptionsOf,
  pickPreviewSources,
} from "@imhogen/engine/records/options-from"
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
import { pickPreviewKey } from "@imhogen/engine/fields/multi-pick"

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

// Workbook 5 keeps its real order, so P3b.1 waits for P3a.3.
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

// P3a.2's stages of the sample's meat slicer, S1 to S5.
const stages = [
  "Load Meat",
  "Set Slice Thickness",
  "Start Machine",
  "Feed Meat",
  "Slice Meat",
]

// Everything before P3b.1, with P3a.3 locked unless `withDiagram` is false.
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("P3a.2", {
    operations: stages.map((stage) => ({ stage })),
  })

  if (withDiagram) {
    await addRecord("P3a.3")
  }
}

// A function row with every needed cell written.
function row(cells: Record<string, string> = {}) {
  return {
    name: "Convert Electrical Energy",
    parameters: "Power",
    units: "W",
    quantities: "220–240",
    linkedSid: "S3",
    operators: "Electric Motor",
    operatorsDescription: "Converts electricity into rotation",
    evokedFunction: "",
    evokedDescription: "",
    ...cells,
  }
}

async function draft(values: JsonObject, after?: { updatedAt: Date }) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P3b.1",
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
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P3b.1 complete function structure", () => {
  it("opens on Tier 1 in the P3b folder once P3a.3 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P3b.1"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P3a.3")

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P3b.1")?.folder).toBe("P3b")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the AE and CR read it, and no one else", async () => {
    expect(await can(database, le, projectId, "P3b.1", "write")).toBe(true)
    expect(await can(database, he, projectId, "P3b.1", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kojo Antwi", "AE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P3b.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P3b.1", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Esi Quaye", "QA"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P3b.1", "read")).toBe(
        false
      )
    }
  })

  it("starts on one row numbered by the app, and holds the HE's Review Comments", () => {
    const table = p3b1.fields.find((field) => field.key === "functions")

    expect(table).toMatchObject({ type: "table", startsWithRow: true })
    expect(
      table?.type === "table" ? table.columns.map(({ label }) => label) : []
    ).toEqual([
      "FID",
      "Function Name",
      "Parameters",
      "Units",
      "Quantities",
      "Linked SID",
      "Operators",
      "Operators Description",
      "Evoked Functions",
      "Evoked Function Description",
    ])
    expect(table?.type === "table" && table.columns[0]?.numbered).toBe(true)
    expect(p3b1.reviewFields).toEqual(["reviewComments"])
  })

  it("offers P3a.2's stages as S and the SID with the stage", async () => {
    const live = await liveColumnOptionsOf(database, projectId, "P3b.1")

    expect(live.get("functions")?.get("linkedSid")).toEqual([
      "S1: Load Meat",
      "S2: Set Slice Thickness",
      "S3: Start Machine",
      "S4: Feed Meat",
      "S5: Slice Meat",
    ])
  })

  it("opens P3a.2 from a picked stage", async () => {
    const sources = new Map(
      await pickPreviewSources(database, projectId, "P3b.1")
    )

    expect(sources.get(pickPreviewKey("functions", "linkedSid", "S4"))).toEqual(
      { tool: "P3a.2" }
    )
  })

  it("takes several stages for one function, and refuses one P3a.2 does not have", async () => {
    const stray = await draft({ functions: [row({ linkedSid: "S3, S9" })] })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: stray.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "functions",
        row: 0,
        column: "linkedSid",
        message: "S9 is not one of the options",
      }),
    ])

    const fixed = await draft(
      { functions: [row({ name: "Feed Meat", linkedSid: "S3, S4" })] },
      stray
    )

    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: fixed.id },
    })

    expect(submitted.state).toBe("submitted")
  })

  it("refuses a row missing a needed cell, and says which row", async () => {
    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: {
          recordId: (
            await draft({
              functions: [row(), row({ units: "", linkedSid: "" })],
            })
          ).id,
        },
      })
    )

    expect(
      said.map(({ field: key, row: at, column }) => [key, at, column])
    ).toEqual([
      ["functions", 1, "units"],
      ["functions", 1, "linkedSid"],
    ])
  })

  it("needs an evoked function and its description together", async () => {
    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: {
          recordId: (
            await draft({
              functions: [
                row({ evokedFunction: "Hold Meat" }),
                row({
                  evokedDescription: "Holds meat in place during cutting.",
                }),
                row({
                  evokedFunction: "Hold Meat",
                  evokedDescription: "Holds meat in place during cutting.",
                }),
              ],
            })
          ).id,
        },
      })
    )

    expect(said).toEqual([
      expect.objectContaining({
        row: 0,
        column: "evokedDescription",
        message: "Required with the Evoked Functions",
      }),
      expect.objectContaining({
        row: 1,
        column: "evokedFunction",
        message: "Required with the Evoked Function Description",
      }),
    ])
  })

  it("keeps the function name as typed, and bolds its first word only in the PDF", async () => {
    const record = await draft({
      functions: [row({ name: "Position Meat", linkedSid: "S1" })],
    })

    expect(record.payload.functions).toEqual([
      expect.objectContaining({ name: "Position Meat" }),
    ])

    const table = sectionsOf(p3b1, record.payload).find(
      (section) => section.kind === "table"
    )

    expect(table).toMatchObject({
      kind: "table",
      rows: [["1", "Position Meat", "Power", "W", "220–240", "S1"]].map(
        (cells) => expect.arrayContaining(cells)
      ),
      boldFirstWord: [
        false,
        true,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
      ],
    })
    expect(firstWordOf("Position Meat")).toEqual({
      first: "Position",
      rest: " Meat",
    })
    expect(firstWordOf("  ")).toEqual({ first: "", rest: "" })
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock it", async () => {
    const functions = [row(), row({ name: "Slice Meat", linkedSid: "S5" })]

    const record = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft({ functions })).id },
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
        toolId: "P3b.1",
        cycle: 1,
        values: { functions, reviewComments: "Add the guard's function" },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Add the guard's function")

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
  })

  it("lets the HE send it back, so the LE can change it", async () => {
    const record = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft({ functions: [row()] })).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: {
        recordId: record.id,
        reason: "Split the motor's function in two",
      },
    })

    expect(back.state).toBe("draft")
  })
})

describe("a column's first word in bold and a column needed with another", () => {
  const withColumns = (columns: unknown[]) => () =>
    defineTool({
      id: "X1",
      name: "Test",
      workbook: "wb05",
      fields: [
        {
          key: "rows",
          label: "Rows",
          type: "table",
          // SAFETY: the columns are checked by defineTool, which is the test.
          columns: columns as never,
        },
      ],
    })

  it("sets only a text column's first word in bold", () => {
    expect(
      withColumns([
        { key: "a", label: "A", type: "longText", emphasis: "firstWord" },
      ])
    ).toThrow("Only a text column sets its first word in bold")
  })

  it("needs the other column to be one the form writes", () => {
    expect(
      withColumns([{ key: "a", label: "A", type: "text", requiredWith: "b" }])
    ).toThrow("b is not another column the form writes")
  })
})
