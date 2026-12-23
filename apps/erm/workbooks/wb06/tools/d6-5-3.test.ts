import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { draftingExecutionStart } from "@/server/drafting/drafting-execution"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d653 } from "./d6-5-3"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let ae: string

async function addProject(track = "Tier_1") {
  const requestId = `DEE-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ($1, $2, $3) RETURNING id",
    ["Kamsmet Trailer Systems", requestId, track]
  )

  return rows[0]!.id
}

async function addPerson(name: string, held: Role[]) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replaceAll(" ", ".")}@imhogen.test`]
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

// D6.5.2's sample items: a sub-assembly, a part under it, and a part four
// levels deep.
const decomposition: JsonObject = {
  items: [
    { level1: "Frames and Extras", partNumber: "IMHO-FRM-001" },
    {
      level1: "Frames and Extras",
      level2: "FR023:1",
      partNumber: "IMHO-PRT-023",
    },
    {
      level1: "Wheels",
      level2: "WH003:1",
      level3: "Wheel assembly:1",
      level4: "Disc 152F-406",
      partNumber: "IMHO-PRT-152",
    },
  ],
}

// P6.2 to D6.5.2 locked, which opens D6.5.3, unless `withD652` is false.
async function unblocked(withD652 = true) {
  for (const toolId of ["P6.2", "D6.5.1", "D6.5.2a"]) {
    await addRecord(toolId, {})
  }

  if (withD652) {
    await addRecord("D6.5.2", decomposition)
  }
}

const phases = [
  "representation",
  "presentation",
  "sheetMetal",
  "placement",
  "bom",
  "dimensions",
  "notes",
]

// A row as the AE keeps it: every phase `phase`, or N/A for sheet metal.
function component(componentName: string, phase = "Done"): JsonObject {
  return {
    componentName,
    assignee: "Assigned Engineer",
    priority: "High",
    ...Object.fromEntries(
      phases.map((key) => [key, key === "sheetMetal" ? "N/A" : phase])
    ),
    qaReviewer: "Assigned Engineer",
  }
}

function tracked(...rows: JsonObject[]): JsonObject {
  return {
    components: [
      component("Frames and Extras"),
      component("FR023:1"),
      component("Disc 152F-406"),
      ...rows,
    ],
  }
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

  projectId = await addProject()
  ae = await addPerson("Assigned Engineer", ["AE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.5.3 drafting execution engine", () => {
  it("opens on Tier 1 once D6.5.2 locks, after it in the Drafting folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.5.3"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.5.2", decomposition)

    expect(await open()).toHaveLength(1)

    const order = wb06.tools.map((each) => each.tool)

    expect(order.indexOf("D6.5.3")).toBe(order.indexOf("D6.5.2") + 1)
    expect(wb06.tools.find((each) => each.tool === "D6.5.3")?.folder).toBe(
      "drafting"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write and lock it, the PM, LE, LD and CR read it, and the client not see it", async () => {
    const pm = await addPerson("Project Manager", ["PM"])
    const le = await addPerson("Lead Engineer", ["LE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const cr = await addPerson("CR Checker", ["CR"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "D6.5.3", "write")).toBe(true)

    for (const reader of [pm, le, ld, cr]) {
      expect(await can(database, reader, projectId, "D6.5.3", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "D6.5.3", "write")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "D6.5.3", "read")).toBe(false)
  })

  it("starts with one row per D6.5.2 item, named by its deepest level, every phase Pending", async () => {
    const start = await draftingExecutionStart(database, projectId)
    const pending = Object.fromEntries(phases.map((key) => [key, "Pending"]))

    expect(start.components).toEqual([
      { componentName: "Frames and Extras", ...pending },
      { componentName: "FR023:1", ...pending },
      { componentName: "Disc 152F-406", ...pending },
    ])
  })

  it("works out each row's Overall Status from its phases", () => {
    const values: JsonObject = {
      components: [
        component("A", "Pending"),
        component("B"),
        { ...component("C"), dimensions: "WIP" },
        Object.fromEntries(phases.map((key) => [key, "Pending"])),
      ],
    }

    // As the PDF shows it, its worked-out cells filled in.
    const [section] = sectionsOf(d653, {
      ...values,
      ...computedCells(d653.fields, values),
    })

    const status = (row: number) =>
      section?.kind === "table" ? section.rows[row]?.[11] : undefined

    expect(section?.kind === "table" && section.columns[11]).toBe(
      "Overall Status"
    )
    expect(status(0)).toBe("In Progress")
    expect(status(1)).toBe("Ready for QA")
    expect(status(2)).toBe("In Progress")
    expect(status(3)).toBe("Not Started")
  })

  it("refuses a submit while a row is not Ready for QA, naming it", async () => {
    const values = tracked()
    // SAFETY: tracked() writes components as an array of rows.
    const rows = values.components as JsonObject[]

    rows[2] = { ...rows[2], dimensions: "WIP" }

    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "D6.5.3",
        cycle: 1,
        values,
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "components",
        message: "Every component must be Ready for QA: Item ID 3",
      }),
    ])
  })

  it("refuses a submit with a D6.5.2 row removed or renamed", async () => {
    const values = tracked()
    // SAFETY: tracked() writes components as an array of rows.
    const rows = values.components as JsonObject[]

    rows[1] = { ...rows[1], componentName: "Renamed" }

    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "D6.5.3",
        cycle: 1,
        values,
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({ row: 1, column: "componentName" }),
    ])
  })

  it("locks on the AE's submit with every row Ready for QA, an added row included", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "D6.5.3",
        cycle: 1,
        values: tracked(component("Wheel nut")),
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("locked")
  })
})
