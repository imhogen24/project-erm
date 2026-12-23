import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { withKeptRowCounts } from "@/server/records/kept-rows"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { assetManifestStart } from "@/server/rendering/asset-manifest"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { rndD13 } from "./rnd-d1-3"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let ae: string

async function addProject(track = "Tier_1") {
  const requestId = `RND-${Math.round(Math.random() * 1e12)}`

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
    if (role !== "MKT") {
      await database.pool.query(
        "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
        [rows[0]!.id, projectId, role]
      )
    }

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

async function addRender(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 41943040, 'image/tiff', $3, $4) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, ae, projectId]
  )

  return fileReference(rows[0]!.id)
}

// The project's locked RND.D1.1: two components rendered at 4K.
const execution: JsonObject = {
  baseWidth: 3840,
  baseHeight: 2160,
  coreEngine: "GPU / CUDA",
  targetSamples: 256,
  components: [
    { pid: "1", componentName: "Main Chassis Frame" },
    { pid: "2", componentName: "Suspension Sub-Assembly" },
  ],
}

// A filled-in asset row for a component, its render file and its BIP
// check.
function row(componentName: string, bipIntegrity = "Verified"): JsonObject {
  return {
    componentName,
    assetType: "Hero Render",
    cameraProfile: "Perspective 45° Front",
    resolution: "3840x2160",
    fileFormat: ".TIFF",
    bipIntegrity,
  }
}

async function asset(
  componentName: string,
  bipIntegrity = "Verified"
): Promise<JsonObject> {
  return {
    ...row(componentName, bipIntegrity),
    renderFile: await addRender(`${componentName}.tiff`),
  }
}

function manifest(...rows: JsonObject[]): JsonObject {
  return {
    projectShortCode: "MSL",
    variantCode: "ST",
    subsystemClass: "200",
    assets: rows,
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
  await addRecord("D6.5.1", { projectCode: "MSL" })
  await addRecord("D6.5.2")
  await addRecord("RND.D1.1", execution)
  await addRecord("RND.D1.2")
})

afterAll(async () => {
  await database.pool.end()
})

describe("RND.D1.3 Rendering asset manifest", () => {
  it("opens once RND.D1.2 locks, the last tool of Workbook 14", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "RND.D1.3"
      )

    expect(await open()).toHaveLength(1)

    projectId = await addProject()
    await addRecord("D6.5.2")
    await addRecord("RND.D1.1", execution)

    expect(await open()).toEqual([])
  })

  it("lets the AE write it, the LE approve it, the PM, LD, HE, CR, IT/Admin and MKT read it, and the client not see it", async () => {
    const le = await addPerson("Lead Engineer", ["LE"])

    const readers = [
      await addPerson("Project Manager", ["PM"]),
      await addPerson("Lead Draftsman", ["LD"]),
      await addPerson("Head of Engineering", ["HE"]),
      await addPerson("CR Checker", ["CR"]),
      await addPerson("System Admin", ["IT/Admin"]),
      await addPerson("Marketing Hub", ["MKT"]),
    ]

    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "RND.D1.3", "write")).toBe(true)
    expect(await can(database, le, projectId, "RND.D1.3", "approve")).toBe(true)

    for (const reader of readers) {
      expect(await can(database, reader, projectId, "RND.D1.3", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "RND.D1.3", "write")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "RND.D1.3", "read")).toBe(
      false
    )
  })

  it("starts on D6.5.1's code and one row per RND.D1.1 component, with its name and resolution, which stay", async () => {
    expect(await assetManifestStart(database, projectId)).toEqual({
      projectShortCode: "MSL",
      assets: [
        { componentName: "Main Chassis Frame", resolution: "3840x2160" },
        { componentName: "Suspension Sub-Assembly", resolution: "3840x2160" },
      ],
    })

    const shown = await withKeptRowCounts(database, projectId, rndD13)
    const table = shown.fields.find((field) => field.key === "assets")

    expect(table?.type === "table" && table.keptRows?.count).toBe(2)
  })

  it("numbers each asset from the short code, an added row next, and checks the prefix", async () => {
    const values = manifest(
      { componentName: "Main Chassis Frame" },
      { componentName: "Suspension Sub-Assembly" },
      { componentName: "Main Chassis Frame" }
    )

    expect(computedCells(rndD13.fields, values)).toEqual({
      assets: [
        expect.objectContaining({
          assetId: "RND-MSL-01",
          namingStatus: "Valid",
        }),
        expect.objectContaining({
          assetId: "RND-MSL-02",
          namingStatus: "Valid",
        }),
        expect.objectContaining({
          assetId: "RND-MSL-03",
          namingStatus: "Valid",
        }),
      ],
    })

    expect(
      computedCells(rndD13.fields, { ...values, variantCode: "" })
    ).toEqual({
      assets: [
        expect.objectContaining({ namingStatus: "Missing prefix" }),
        expect.objectContaining({ namingStatus: "Missing prefix" }),
        expect.objectContaining({ namingStatus: "Missing prefix" }),
      ],
    })
  })

  it("refuses a submit while a render's BIP source is Not Verified, naming it", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "RND.D1.3",
        cycle: 1,
        values: manifest(
          await asset("Main Chassis Frame"),
          await asset("Suspension Sub-Assembly", "Not Verified")
        ),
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
        field: "assets",
        message:
          "BIP Source Integrity must be Verified in every row: RND-MSL-02",
      }),
    ])
  })

  it("refuses a submit while a row is incomplete, naming the cell", async () => {
    const submitted = async (values: JsonObject) =>
      refusal(
        submitRecord({
          ctx: { database, actor: ae },
          input: {
            recordId: (
              await saveDraft({
                ctx: { database, actor: ae },
                input: {
                  projectId,
                  toolId: "RND.D1.3",
                  cycle: 1,
                  values,
                },
              })
            ).id,
          },
        })
      )

    expect(
      await submitted(
        manifest(
          await asset("Main Chassis Frame"),
          row("Suspension Sub-Assembly")
        )
      )
    ).toEqual([expect.objectContaining({ row: 1, column: "renderFile" })])
  })

  it("refuses a submit with an RND.D1.1 row renamed", async () => {
    const submitted = async (values: JsonObject) =>
      refusal(
        submitRecord({
          ctx: { database, actor: ae },
          input: {
            recordId: (
              await saveDraft({
                ctx: { database, actor: ae },
                input: {
                  projectId,
                  toolId: "RND.D1.3",
                  cycle: 1,
                  values,
                },
              })
            ).id,
          },
        })
      )

    expect(
      await submitted(
        manifest(
          await asset("Renamed frame"),
          await asset("Suspension Sub-Assembly")
        )
      )
    ).toEqual([expect.objectContaining({ row: 0, column: "componentName" })])
  })

  it("goes to the LE on submit, locks on their approval, and tells the PM and MKT", async () => {
    const le = await addPerson("Lead Engineer", ["LE"])
    const pm = await addPerson("Project Manager", ["PM"])
    const mkt = await addPerson("Marketing Hub", ["MKT"])

    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "RND.D1.3",
        cycle: 1,
        values: manifest(
          await asset("Main Chassis Frame"),
          await asset("Suspension Sub-Assembly"),
          await asset("Main Chassis Frame")
        ),
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")

    const { rows: asked } = await database.pool.query<{ person_id: string }>(
      "SELECT person_id FROM notifications WHERE kind = 'approval_needed'"
    )

    expect(asked.map((row) => row.person_id)).toEqual([le])

    const approved = await approveRecord({
      ctx: { database, actor: le },
      input: { recordId: submitted.id },
    })

    expect(approved.state).toBe("locked")
    expect(computedCells(rndD13.fields, approved.payload).assets).toEqual([
      expect.objectContaining({ assetId: "RND-MSL-01", namingStatus: "Valid" }),
      expect.objectContaining({ assetId: "RND-MSL-02" }),
      expect.objectContaining({ assetId: "RND-MSL-03" }),
    ])

    const { rows: told } = await database.pool.query<{ person_id: string }>(
      "SELECT person_id FROM notifications WHERE kind = 'lock_announced' ORDER BY person_id"
    )

    expect(told.map((row) => row.person_id).toSorted()).toEqual(
      [pm, mkt].toSorted()
    )

    expect(await can(database, mkt, projectId, "RND.D1.3", "read")).toBe(true)
  })

  it("prints both sections, each render's file kept for a thumbnail", async () => {
    const values = manifest(await asset("Main Chassis Frame"))

    const printed = sectionsOf(rndD13, {
      ...values,
      ...computedCells(rndD13.fields, values),
    })

    expect(JSON.stringify(printed)).toContain("Subsystem Classification")

    const catalog = printed.find((section) => section.kind === "table")

    expect(catalog?.kind === "table" && catalog.rows[0]?.[0]).toBe("RND-MSL-01")
    expect(catalog?.kind === "table" && catalog.pictures).toEqual([
      expect.objectContaining({ row: 0, column: 6 }),
    ])
  })
})
