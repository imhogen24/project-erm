import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { sectionsOf } from "@/server/pdf/sections"
import { uploadIdsOf } from "@imhogen/engine/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d652a } from "./d6-5-2a"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let le: string

async function addProject(track = "Tier_1") {
  const requestId = `STD-${Math.round(Math.random() * 1e12)}`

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

// P6.2 and D6.5.1 locked, which opens D6.5.2a, unless `withD651` is false.
async function unblocked(withD651 = true) {
  await addRecord("P6.2", { tree: [] })

  if (withD651) {
    await addRecord("D6.5.1", {})
  }
}

const picture = fileReference("00000000-0000-4000-8000-000000000001")

// The two components from the issue, a picture on the first.
function filled(): JsonObject {
  return {
    components: [
      {
        category: "Fasteners",
        subcategory: "Bolts",
        partName: "Hex bolt",
        specification: "ISO 4017, grade 8.8",
        sizes: "M8, M10, M12",
        image: picture,
        modelAvailable: "Yes",
      },
      {
        category: "Bearings",
        subcategory: "Ball bearings",
        partName: "Deep groove bearing",
        specification: "SKF 6204",
        sizes: "20 mm bore",
        modelAvailable: "No",
      },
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

describe("D6.5.2a standard component data", () => {
  it("opens on Tier 1 once D6.5.1 locks, after it in the Drafting folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.5.2a"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.5.1", {})

    expect(await open()).toHaveLength(1)

    const order = wb06.tools.map((each) => each.tool)

    expect(order.indexOf("D6.5.2a")).toBe(order.indexOf("D6.5.1") + 1)
    expect(wb06.tools.find((each) => each.tool === "D6.5.2a")?.folder).toBe(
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

    expect(await can(database, le, projectId, "D6.5.2a", "write")).toBe(true)

    for (const reader of [pm, ae, ld, he, cr]) {
      expect(await can(database, reader, projectId, "D6.5.2a", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "D6.5.2a", "write")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "D6.5.2a", "read")).toBe(
      false
    )
  })

  it("numbers the Item IDs 1.0, 2.0, 3.0 and takes a picture in the Image column", () => {
    const table = d652a.fields.find((field) => field.key === "components")

    const column =
      table?.type === "table"
        ? table.columns.find((each) => each.key === "image")
        : undefined

    expect([0, 1, 2].map((row) => serialOf({ suffix: ".0" }, row))).toEqual([
      "1.0",
      "2.0",
      "3.0",
    ])
    expect(column?.type === "fileLink" && column.picture).toBe(true)
    expect(table?.type === "table" && table.startsWithRow).toBe(true)
  })

  it("refuses a row with no Part Name, naming its Item ID", async () => {
    const values = filled()
    // SAFETY: filled() writes components as an array of rows.
    const rows = values.components as JsonObject[]

    rows[1] = { ...rows[1], partName: "" }

    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "D6.5.2a",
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
        field: "components",
        row: 1,
        column: "partName",
        message: "Item ID 2.0: Required",
      }),
    ])
  })

  it("locks on the LE's submit", async () => {
    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "D6.5.2a",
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

  it("puts each picture in the PDF table as a thumbnail, by row and column", () => {
    const [section] = sectionsOf(d652a, filled())

    expect(section?.kind).toBe("table")

    if (section?.kind !== "table") return

    expect(section.title).toBe("Standard components")
    expect(section.columns).toEqual([
      "Item ID",
      "Category",
      "Subcategory",
      "Part Name",
      "Typical Specification",
      "Sizes/Options",
      "Image",
      "Model Available",
      "Notes",
    ])
    expect(section.rows.map((row) => row[0])).toEqual(["1.0", "2.0"])
    expect(section.pictures).toEqual([
      { row: 0, column: 6, image: "00000000-0000-4000-8000-000000000001" },
    ])
    expect(uploadIdsOf(d652a, filled())).toEqual([
      "00000000-0000-4000-8000-000000000001",
    ])
  })
})
