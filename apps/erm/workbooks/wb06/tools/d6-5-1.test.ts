import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { eddmsHubStart, eddmsHubValues } from "@/server/drafting/eddms-hub"
import { stalePicks } from "@imhogen/engine/fields/people-columns"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { withPeopleOptions } from "@imhogen/engine/records/people-options"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d651 } from "./d6-5-1"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let pm: string

async function addProject(track = "Tier_1") {
  const requestId = `CAD-${Math.round(Math.random() * 1e12)}`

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

// P6.2 locked, which opens Workbook 6, unless `withP62` is false.
async function unblocked(withP62 = true) {
  if (withP62) {
    await addRecord("P6.2", { tree: [] })
  }
}

const deadlines = {
  representationDeadline: "2027-02-01",
  presentationDeadline: "2027-02-08",
  sheetMetalDeadline: "2027-02-15",
  placementDeadline: "2027-02-22",
  bomDeadline: "2027-03-01",
  dimensioningDeadline: "2027-03-08",
  notesDeadline: "2027-03-15",
}

// What the PM sends: 1.0, the title block, and one file name in Key D.
function filled(): JsonObject {
  const start = eddmsHubStart()

  return {
    ...start,
    projectCode: "MSL",
    ...deadlines,
    titleBlock: [
      { variable: "Company Name", value: "IMHOGEN LTD" },
      { variable: "Drawing Format", value: "A3 / A4 Landscape" },
      { variable: "General Tolerances", value: "ISO 2768-mK" },
      { variable: "Projection Method", value: "Third-Angle (ISO 5456-2)" },
      { variable: "Standard Units", value: "Millimeters (mm)" },
      { variable: "Revision Code", value: "00 (Initial Release)" },
    ],
    keyA: [{ code: "FB", meaning: "Flat Bed Trailer Baseline" }],
    keyB: [{ code: "100", domain: "Primary Structural Frame / Chassis" }],
    keyC: [
      {
        prefix: "A",
        asset: "Assembly or Sub-Assembly",
        template: ".iam (Standard or Weldment environment)",
      },
      {
        prefix: "P",
        asset: "Individual Fabricated or Sourced Part",
        template: ".ipt (Standard solid or Sheet Metal environment)",
      },
    ],
    keyD: [
      { variant: "FB", subsystem: "100", element: "A00", name: "Base Frame" },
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
  pm = await addPerson("Project Manager", ["PM"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.5.1 EDDMS project hub", () => {
  it("opens on Tier 1 once P6.2 locks, in the Drafting folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.5.1"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P6.2", { tree: [] })

    expect(await open()).toHaveLength(1)
    expect(wb06.tools.find((each) => each.tool === "D6.5.1")?.folder).toBe(
      "drafting"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write and lock it, the LE, AE, LD and CR read it, and no one else see it", async () => {
    const le = await addPerson("Lead Engineer", ["LE"])
    const ae = await addPerson("Assigned Engineer", ["AE"])
    const ld = await addPerson("Lead Draftsman", ["LD"])
    const cr = await addPerson("CR Checker", ["CR"])
    const he = await addPerson("Head of Engineering", ["HE"])
    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, pm, projectId, "D6.5.1", "write")).toBe(true)

    for (const reader of [le, ae, ld, cr]) {
      expect(await can(database, reader, projectId, "D6.5.1", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "D6.5.1", "write")).toBe(
        false
      )
    }

    for (const outsider of [he, client]) {
      expect(await can(database, outsider, projectId, "D6.5.1", "read")).toBe(
        false
      )
    }
  })

  it("fills 1.0's pink fields from the project and the person filling it in", async () => {
    const values = await eddmsHubValues(
      database,
      projectId,
      null,
      "Project Manager",
      new Date("2027-01-10T09:00:00Z")
    )

    expect(values).toMatchObject({
      title: "Kamsmet Trailer Systems",
      project: "Kamsmet Trailer Systems",
      manager: "Project Manager",
      category: "Tier 1",
      designer: "Project Manager",
      creationDate: "10/01/2027",
    })
    expect(values.partNumber).toMatch(/^CAD-/)
  })

  it("starts with the sheet's Subject, title block values and Key C templates", () => {
    expect(eddmsHubStart()).toEqual({
      subject: "3D Modeling & Manufacturing Documentation",
      titleBlock: [
        {},
        {},
        { value: "ISO 2768-mK" },
        { value: "Third-Angle (ISO 5456-2)" },
        { value: "Millimeters (mm)" },
        { value: "00 (Initial Release)" },
      ],
      keyC: [
        { template: ".iam (Standard or Weldment environment)" },
        { template: ".ipt (Standard solid or Sheet Metal environment)" },
      ],
    })
  })

  it("lists the Engineer from the project's LE and AEs only", async () => {
    await addPerson("Lead Engineer", ["LE"])
    await addPerson("Assigned Engineer", ["AE"])
    await addPerson("Lead Draftsman", ["LD"])

    const shown = await withPeopleOptions(database, d651, projectId)
    const engineer = shown.fields.find((field) => field.key === "engineer")
    const author = shown.fields.find((field) => field.key === "author")

    expect(engineer?.type === "select" && engineer.options).toEqual([
      "Assigned Engineer",
      "Lead Engineer",
    ])
    expect(author?.type === "select" && author.options).toEqual([
      "Assigned Engineer",
      "Lead Draftsman",
      "Lead Engineer",
      "Project Manager",
    ])
  })

  it("builds each file name from the Project Code and the row, blank while a part is missing", () => {
    const cells = computedCells(d651.fields, {
      projectCode: "MSL",
      keyD: [
        { variant: "FB", subsystem: "100", element: "A00", name: "Base Frame" },
        { variant: "FB", subsystem: "", element: "P01", name: "Side Rail" },
      ],
    })

    expect(cells.keyD).toEqual([
      expect.objectContaining({
        projectCode: "MSL",
        fileName: "MSL-FB-100-A00 Base Frame",
      }),
      expect.objectContaining({ projectCode: "MSL", fileName: "" }),
    ])
  })

  it("clears a Key D pick whose Key A or Key B code is removed", () => {
    const stale = stalePicks(d651.fields, {
      keyA: [{ code: "HB" }],
      keyB: [{ code: "100" }],
      keyD: [{ variant: "FB", subsystem: "100", element: "A00" }],
    })

    expect(stale).toEqual([{ table: "keyD", row: 0, column: "variant" }])
  })

  it("refuses submit without the Project Code or a deadline, naming each", async () => {
    const values = filled()
    delete values.projectCode
    delete values.notesDeadline

    const record = await saveDraft({
      ctx: { database, actor: pm },
      input: {
        projectId,
        toolId: "D6.5.1",
        cycle: 1,
        values,
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: pm },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "projectCode", message: "Required" }),
        expect.objectContaining({
          field: "notesDeadline",
          message: "Required",
        }),
      ])
    )
  })

  it("refuses a Key D row missing a column, or picking a code Key A does not hold", async () => {
    const values = filled()
    values.keyD = [{ variant: "HB", subsystem: "100", element: "", name: "X" }]

    const record = await saveDraft({
      ctx: { database, actor: pm },
      input: {
        projectId,
        toolId: "D6.5.1",
        cycle: 1,
        values,
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: pm },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "keyD",
          row: 0,
          column: "element",
          message: "Row 1: Required",
        }),
        expect.objectContaining({
          field: "keyD",
          row: 0,
          column: "variant",
          message:
            "Must be one listed in Key A: System / model variant identifier",
        }),
      ])
    )
  })

  it("locks on the PM's submit", async () => {
    const record = await saveDraft({
      ctx: { database, actor: pm },
      input: {
        projectId,
        toolId: "D6.5.1",
        cycle: 1,
        values: filled(),
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("locked")
  })

  it("shows every section and the built file names in the PDF", () => {
    const shown = { ...filled() }
    const values = { ...shown, ...computedCells(d651.fields, shown) }
    const sections = sectionsOf(d651, values)

    expect(sections.map((section) => section.title)).toEqual(
      expect.arrayContaining([
        "1.0 Project metadata & deadlines",
        "2.0 Global title block variables (standardized for all sheets)",
        "Key A: System / model variant identifier",
        "Key B: Subsystem classification (hierarchical hundreds)",
        "Key C: Element type codes",
        "Key D: File names",
      ])
    )

    const keyD = sections.find(
      (section) => section.title === "Key D: File names"
    )

    expect(keyD?.kind === "table" && keyD.rows[0]).toEqual(
      expect.arrayContaining(["1", "MSL", "MSL-FB-100-A00 Base Frame"])
    )
  })
})
