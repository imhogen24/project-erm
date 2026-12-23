import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  decompositionRows,
  masterModelStart,
} from "@/server/drafting/model-decomposition"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d652 } from "./d6-5-2"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let le: string

async function addProject(track = "Tier_1") {
  const requestId = `MMD-${Math.round(Math.random() * 1e12)}`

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

// The sheet's sample tree: two branches under Frames and Extras, and one
// four levels deep under Wheels.
const sampleTree: JsonObject[] = [
  {
    levelZero: "Trailer",
    levelOne: "Frames and Extras",
    levelTwo: "FR023:1",
  },
  {
    levelZero: "Trailer",
    levelOne: "Frames and Extras",
    levelTwo: "ISO 657-1 - L25x25x3:1",
  },
  {
    levelZero: "Trailer",
    levelOne: "Wheels",
    levelTwo: "WH003:1",
    levelThree: "Wheel assembly:1",
    levelFour: "Disc 152F-406",
  },
]

// P6.2, D6.5.1 and D6.5.2a locked, which opens D6.5.2, unless `withD652a`
// is false.
async function unblocked(withD652a = true) {
  await addRecord("P6.2", { tree: sampleTree })
  await addRecord("D6.5.1", {})

  if (withD652a) {
    await addRecord("D6.5.2a", {})
  }
}

function item(
  partNumber: string,
  levels: Record<string, string>,
  level: number
): JsonObject {
  return {
    hierarchyLevel: `Level ${level}`,
    categoryType: level === 1 ? "Sub-Assembly" : "Part",
    ...levels,
    partNumber,
    description: `Item ${partNumber}`,
    material: "S235JR Steel (4mm)",
  }
}

// Three items the LE filled in.
function filled(): JsonObject {
  return {
    items: [
      item("IMHO-FRM-001", { level1: "Frames and Extras" }, 1),
      item(
        "IMHO-PRT-023",
        { level1: "Frames and Extras", level2: "FR023:1" },
        2
      ),
      item("IMHO-WHL-000", { level1: "Wheels" }, 1),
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
  le = await addPerson("Lead Engineer", ["LE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.5.2 master model decomposition", () => {
  it("opens on Tier 1 once D6.5.2a locks, after it in the Drafting folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.5.2"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.5.2a", {})

    expect(await open()).toHaveLength(1)

    const order = wb06.tools.map((each) => each.tool)

    expect(order.indexOf("D6.5.2")).toBe(order.indexOf("D6.5.2a") + 1)
    expect(wb06.tools.find((each) => each.tool === "D6.5.2")?.folder).toBe(
      "drafting"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LE write and lock it, the PM, AE, LD, HE and CR read it, and the client not see it", async () => {
    const pm = await addPerson("Project Manager", ["PM"])
    const ae = await addPerson("Assigned Engineer", ["AE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const he = await addPerson("Head of Engineering", ["HE"])
    const cr = await addPerson("CR Checker", ["CR"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, le, projectId, "D6.5.2", "write")).toBe(true)

    for (const reader of [pm, ae, ld, he, cr]) {
      expect(await can(database, reader, projectId, "D6.5.2", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "D6.5.2", "write")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "D6.5.2", "read")).toBe(false)
  })

  it("starts with one row per sub-assembly and part of P6.2's tree, each path once, in order", async () => {
    const start = await masterModelStart(database, projectId)

    expect(start.items).toEqual([
      {
        hierarchyLevel: "Level 1",
        categoryType: "Sub-Assembly",
        level1: "Frames and Extras",
      },
      {
        hierarchyLevel: "Level 2",
        level1: "Frames and Extras",
        level2: "FR023:1",
      },
      {
        hierarchyLevel: "Level 2",
        level1: "Frames and Extras",
        level2: "ISO 657-1 - L25x25x3:1",
      },
      {
        hierarchyLevel: "Level 1",
        categoryType: "Sub-Assembly",
        level1: "Wheels",
      },
      {
        hierarchyLevel: "Level 2",
        categoryType: "Sub-Assembly",
        level1: "Wheels",
        level2: "WH003:1",
      },
      {
        hierarchyLevel: "Level 3",
        categoryType: "Sub-Assembly",
        level1: "Wheels",
        level2: "WH003:1",
        level3: "Wheel assembly:1",
      },
      {
        hierarchyLevel: "Level 4",
        level1: "Wheels",
        level2: "WH003:1",
        level3: "Wheel assembly:1",
        level4: "Disc 152F-406",
      },
    ])
  })

  it("starts empty from a tree with no branches, and stops a path at its first empty level", () => {
    expect(decompositionRows([])).toEqual([])
    expect(
      decompositionRows([{ levelOne: "Frame", levelTwo: "", levelThree: "X" }])
    ).toEqual([{ hierarchyLevel: "Level 1", level1: "Frame" }])
  })

  it("refuses a missing Material Spec, naming its Item ID", async () => {
    const values = filled()
    // SAFETY: filled() writes items as an array of rows.
    const rows = values.items as JsonObject[]

    rows[2] = { ...rows[2], material: "" }

    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "D6.5.2",
        cycle: 1,
        values,
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: le },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "items",
        row: 2,
        column: "material",
        message: "Item ID 3: Required",
      }),
    ])
  })

  it("refuses a Part Number used twice, in any case, naming both rows", async () => {
    const values = filled()
    // SAFETY: filled() writes items as an array of rows.
    const rows = values.items as JsonObject[]

    rows[2] = { ...rows[2], partNumber: " imho-frm-001 " }

    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "D6.5.2",
        cycle: 1,
        values,
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: le },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        row: 0,
        column: "partNumber",
        message: "Item ID 1: the same Part Number (iProperty) as Item ID 3",
      }),
      expect.objectContaining({
        row: 2,
        column: "partNumber",
        message: "Item ID 3: the same Part Number (iProperty) as Item ID 1",
      }),
    ])
  })

  it("locks on the LE's submit", async () => {
    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "D6.5.2",
        cycle: 1,
        values: filled(),
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: le },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("locked")
  })

  it("shows the table in the PDF", () => {
    const [section] = sectionsOf(d652, filled())

    expect(section?.kind === "table" && section.title).toBe(
      "Master decomposition"
    )
    expect(section?.kind === "table" && section.rows[1]).toEqual(
      expect.arrayContaining([
        "2",
        "Level 2",
        "Part",
        "Frames and Extras",
        "FR023:1",
        "IMHO-PRT-023",
      ])
    )
  })
})
