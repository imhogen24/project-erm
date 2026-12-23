import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { evokedFunctionsStart } from "@/server/design/evoked-functions"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { withKeptRowCounts } from "@/server/records/kept-rows"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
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

// Workbook 5 keeps its real order, so P3b.2 waits for P3b.1.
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

// P3b.1's functions as the sample has them, FID 1 to 9, with "Feed Meat",
// FID 9, evoking "Hold Meat".
const functionNames = [
  "Position Meat",
  "Set Thickness",
  "Switch Power",
  "Convert Electrical Energy",
  "Transmit Torque",
  "Rotate Blade",
  "Guard Blade",
  "Guide Carriage",
  "Feed Meat",
]

function sampleFunctions(evoking = true) {
  return functionNames.map((name) => ({
    name,
    evokedFunction: evoking && name === "Feed Meat" ? "Hold Meat" : "",
    evokedDescription:
      evoking && name === "Feed Meat"
        ? "Holds meat in place during cutting."
        : "",
  }))
}

// Everything before P3b.2, with P3b.1 locked unless `withFunctions` is
// false.
async function unblocked(withFunctions = true, evoking = true) {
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
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withFunctions) {
    await addRecord("P3b.1", { functions: sampleFunctions(evoking) })
  }
}

// The sample's evoked function, as the LE fills it in.
function row(cells: Record<string, string> = {}) {
  return {
    name: "Hold Meat",
    parameters: "Motion of Meat",
    units: "mm",
    quantities: "±1",
    linkedFid: "9: Feed Meat",
    operators: "Feed Mechanism",
    operatorsDescription: "Holds meat in place during cutting.",
    importantProperties: "",
    ...cells,
  }
}

async function draft(values: JsonObject, after?: { updatedAt: Date }) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P3b.2",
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

describe("P3b.2 evoked function structure", () => {
  it("opens on Tier 1 in the P3b folder once P3b.1 locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P3b.2"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P3b.1", { functions: sampleFunctions() })

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P3b.2")?.folder).toBe("P3b")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the AE and CR read it, and no one else", async () => {
    expect(await can(database, le, projectId, "P3b.2", "write")).toBe(true)
    expect(await can(database, he, projectId, "P3b.2", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kojo Antwi", "AE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P3b.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P3b.2", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Esi Quaye", "QA"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P3b.2", "read")).toBe(
        false
      )
    }
  })

  it("numbers its rows, bolds the action word, and holds the HE's Review Comments", () => {
    const table = p3b2.fields.find((field) => field.key === "evokedFunctions")

    expect(table).toMatchObject({
      type: "table",
      startsWithRow: true,
      keptRows: { locked: ["linkedFid"] },
    })
    expect(
      table?.type === "table" ? table.columns.map(({ label }) => label) : []
    ).toEqual([
      "EFID",
      "Evoked Function Name",
      "Parameters",
      "Units",
      "Quantities",
      "Linked FID",
      "Operators",
      "Operators Description",
      "Important Properties",
    ])
    expect(table?.type === "table" && table.columns[0]?.numbered).toBe(true)
    expect(
      table?.type === "table" && table.columns[1]?.type === "text"
        ? table.columns[1].emphasis
        : undefined
    ).toBe("firstWord")
    expect(p3b2.reviewFields).toEqual(["reviewComments"])
  })

  it("starts on one row per evoked function P3b.1 names, and keeps it", async () => {
    expect(await evokedFunctionsStart(database, projectId)).toEqual({
      evokedFunctions: [
        {
          name: "Hold Meat",
          operatorsDescription: "Holds meat in place during cutting.",
          linkedFid: "9: Feed Meat",
        },
      ],
    })

    const shown = await withKeptRowCounts(database, projectId, p3b2)

    expect(shown.fields[0]).toMatchObject({
      keptRows: { locked: ["linkedFid"], count: 1 },
    })
  })

  it("starts on the one empty row when P3b.1 names no evoked function", async () => {
    projectId = await addProject()
    await unblocked(true, false)

    expect(await evokedFunctionsStart(database, projectId)).toEqual({})

    const shown = await withKeptRowCounts(database, projectId, p3b2)

    expect(shown.fields[0]).toMatchObject({ keptRows: { count: 0 } })
  })

  it("offers P3b.1's functions as FID and name", async () => {
    const live = await liveColumnOptionsOf(database, projectId, "P3b.2")

    expect(live.get("evokedFunctions")?.get("linkedFid")).toEqual(
      functionNames.map((name, index) => `${index + 1}: ${name}`)
    )
  })

  it("refuses a row missing a needed cell, and says which row", async () => {
    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: {
          recordId: (
            await draft({
              evokedFunctions: [row(), row({ units: "", linkedFid: "" })],
            })
          ).id,
        },
      })
    )

    expect(
      said.map(({ field: key, row: at, column }) => [key, at, column])
    ).toEqual([
      ["evokedFunctions", 1, "units"],
      ["evokedFunctions", 1, "linkedFid"],
    ])
  })

  it("keeps the starting row and its Linked FID, and lets an added row link to any function", async () => {
    const removed = await draft({ evokedFunctions: [] })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: removed.id },
        })
      )
    ).toEqual([expect.objectContaining({ field: "evokedFunctions" })])

    const moved = await draft(
      { evokedFunctions: [row({ linkedFid: "1: Position Meat" })] },
      removed
    )

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: moved.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        row: 0,
        column: "linkedFid",
        message: "Must stay 9: Feed Meat",
      }),
    ])

    const stray = await draft(
      { evokedFunctions: [row(), row({ linkedFid: "12: Stop Machine" })] },
      moved
    )

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: stray.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        row: 1,
        column: "linkedFid",
        message: "12: Stop Machine is not one of the options",
      }),
    ])

    const added = await draft(
      {
        evokedFunctions: [
          row({ name: "Holding Meat Firmly" }),
          row({
            name: "Cool Motor",
            linkedFid: "4: Convert Electrical Energy",
            importantProperties: "Keeps the windings below 80 °C",
          }),
        ],
      },
      stray
    )

    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: added.id },
    })

    expect(submitted.state).toBe("submitted")
  })

  it("starts in FID order, and refuses a submit without a row P3b.1 started it on", async () => {
    projectId = await addProject()
    le = await addPerson("Kwabena Mensah", ["LE"])
    await unblocked()
    await database.pool.query(
      "UPDATE tool_records SET payload = $1 WHERE project_id = $2 AND tool_id = 'P3b.1'",
      [
        {
          functions: sampleFunctions().map((each) =>
            each.name === "Rotate Blade"
              ? {
                  ...each,
                  evokedFunction: "Sharpen Blade",
                  evokedDescription:
                    "A built-in sharpener keeps the edge keen.",
                }
              : each
          ),
        },
        projectId,
      ]
    )

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: {
          recordId: (
            await draft({
              evokedFunctions: [row({ linkedFid: "6: Rotate Blade" })],
            })
          ).id,
        },
      })
    )

    expect(said).toEqual([
      expect.objectContaining({
        message: "Row 2 was started from another tool and cannot be removed",
      }),
    ])
  })

  it("keeps the name as typed, and bolds its first word only in the PDF", async () => {
    const record = await draft({ evokedFunctions: [row()] })

    expect(record.payload.evokedFunctions).toEqual([
      expect.objectContaining({ name: "Hold Meat" }),
    ])

    const table = sectionsOf(p3b2, record.payload).find(
      (section) => section.kind === "table"
    )

    expect(table).toMatchObject({
      kind: "table",
      rows: [
        expect.arrayContaining([
          "1",
          "Hold Meat",
          "Motion of Meat",
          "9: Feed Meat",
        ]),
      ],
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
      ],
    })
  })

  it("tells the HE on submit, who writes the Review Comments and approves it to lock it", async () => {
    const evokedFunctions = [row()]

    const record = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft({ evokedFunctions })).id },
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
        toolId: "P3b.2",
        cycle: 1,
        values: { evokedFunctions, reviewComments: "Add the clamp force" },
        expectedUpdatedAt: shown.updatedAt,
      },
    })

    expect(reviewed.payload.reviewComments).toBe("Add the clamp force")

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
  })

  it("lets the HE send it back, so the LE can change it", async () => {
    const record = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft({ evokedFunctions: [row()] })).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id, reason: "Give the hold its clamp force" },
    })

    expect(back.state).toBe("draft")
  })
})

describe("a table that keeps the rows it starts on", () => {
  const withTable =
    (table: { keptRows: { locked: string[] }; lockedRows?: string[] }) => () =>
      defineTool({
        id: "X1",
        name: "Test",
        workbook: "wb05",
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            columns: [{ key: "a", label: "A", type: "text" }],
            ...table,
          },
        ],
      })

  it("locks only its own columns", () => {
    expect(withTable({ keptRows: { locked: ["b"] } })).toThrow(
      "A kept row's locked cell is one of the table's columns"
    )
  })

  it("is a table the person writes, with no locked rows", () => {
    expect(
      withTable({ keptRows: { locked: ["a"] }, lockedRows: ["One"] })
    ).toThrow("keeps the rows it starts on")
  })
})
