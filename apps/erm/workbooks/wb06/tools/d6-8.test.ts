import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { NATIVE_CAD_ASSEMBLY, revisedFiles } from "@/lib/revised-tdp"
import { recordContent } from "@/server/pdf/record-pdf"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { systemFillsOf } from "@/server/records/fills"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import {
  toolAsShown,
  withoutInternalValues,
} from "@imhogen/engine/records/shown-fields"
import { ValidationError } from "@imhogen/engine/records/validate"
import { revisedTdpStart, revisedTdpValues } from "@/server/review/revised-tdp"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d68 } from "./d6-8"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let engineer: string

async function addProject(track = "Tier_1") {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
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

async function addRecord(toolId: string, payload: JsonObject = {}, cycle = 1) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5)",
    [projectId, toolId, cycle, payload, "2027-01-06T09:00:00Z"]
  )
}

async function addFile(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, 'application/pdf', $3, $4) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, engineer, projectId]
  )

  return fileReference(rows[0]!.id)
}

// P6.2 to D6.6 locked, and D6.7 too unless `withD67` is false.
async function unblocked(withD67 = true) {
  for (const toolId of [
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
    "D6.2",
    "D6.3",
    "D6.4",
    "D6.5",
    "D6.6",
  ]) {
    await addRecord(toolId)
  }

  if (withD67) {
    await addRecord("D6.7")
  }
}

const FORMATS = ["PDF", "Excel/CSV", "JPG", ".iam / .ipt"]

// The four files, each attached unless its place is in `missing`.
async function files(missing: number[] = []) {
  return Promise.all(
    revisedFiles.map(async (description, index) => ({
      description,
      format: FORMATS[index]!,
      ...(!missing.includes(index) && {
        file: await addFile(`file-${index + 1}.pdf`),
      }),
      version: "v2.0",
    }))
  )
}

async function filled(missing: number[] = []): Promise<JsonObject> {
  return {
    newVersion: "v2.0",
    files: await files(missing),
    archived: "Yes",
    readyForQa: "Yes",
  }
}

async function save(values: JsonObject, at?: Date) {
  return saveDraft({
    ctx: { database, actor: engineer },
    input: {
      projectId,
      toolId: "D6.8",
      cycle: 1,
      values,
      expectedUpdatedAt: at,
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

const WELD_MAP = {
  description: "Weld Map",
  format: "PDF",
  version: "v2.0",
}

// Signed and locked, with the four files and, when `added`, a weld map the
// AE added after them.
async function signedAndLocked(added = false) {
  const values = await filled()

  const record = await save(
    added
      ? {
          ...values,
          files: [
            ...z.array(z.record(z.string(), z.string())).parse(values.files),
            { ...WELD_MAP, file: await addFile("weld-map.pdf") },
          ],
        }
      : values
  )

  await signField({
    ctx: { database, actor: engineer },
    input: { recordId: record.id, fieldKey: "aeSignature" },
  })

  return submitRecord({
    ctx: { database, actor: engineer },
    input: { recordId: record.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  projectId = await addProject()
  engineer = await addPerson("Kelvin Boateng", ["AE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.8 revised technical data package", () => {
  it("opens in round 1 once D6.7 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.8"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.7")

    expect(await open()).toEqual([{ toolId: "D6.8", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.8")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write it; the PM, LE, LD, HE, CR and client read it; nobody else sees it", async () => {
    expect(await can(database, engineer, projectId, "D6.8", "write")).toBe(true)

    for (const role of ["PM", "LE", "LD", "HE", "CR", "Client"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.8", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.8", "write")).toBe(
        false
      )
    }

    const outsider = await addPerson("Reader FO", ["FO"])

    expect(await can(database, outsider, projectId, "D6.8", "read")).toBe(false)
  })

  it("starts round 1 on v2.0 and the sheet's four files, after v1.0", async () => {
    expect(revisedTdpStart(1)).toEqual({
      newVersion: "v2.0",
      files: revisedFiles.map((description) => ({
        description,
        version: "v2.0",
      })),
    })

    const values = await revisedTdpValues(
      database,
      projectId,
      null,
      "Kelvin Boateng",
      1,
      new Date("2027-02-01T10:00:00Z")
    )

    expect(values).toEqual({
      compiledBy: "Kelvin Boateng",
      compilationDate: "2027-02-01",
      previousPackage: "v1.0",
    })
    expect(await systemFillsOf(database, projectId, "D6.8", 1)).toEqual({
      "Previous Package": "v1.0",
    })
  })

  it("starts round 2 on v3.0 after the version round 1 compiled", async () => {
    await addRecord("D6.8", { newVersion: "v2.0 - Final Draft" }, 1)

    expect(revisedTdpStart(2).newVersion).toBe("v3.0")
    expect(
      (await revisedTdpValues(database, projectId, null, undefined, 2))
        .previousPackage
    ).toBe("v2.0 - Final Draft")
    expect(await systemFillsOf(database, projectId, "D6.8", 2)).toEqual({
      "Previous Package": "v2.0 - Final Draft",
    })
  })

  it("refuses Submit while a file is missing, naming its row", async () => {
    const record = await save(await filled([1]))

    await signField({
      ctx: { database, actor: engineer },
      input: { recordId: record.id, fieldKey: "aeSignature" },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: engineer },
          input: { recordId: record.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "files",
        message: expect.stringContaining("Final Bill of Materials"),
      }),
    ])
  })

  it("refuses Submit until both answers are Yes and the AE signs", async () => {
    const record = await save({ ...(await filled()), archived: "No" })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: engineer },
          input: { recordId: record.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "archived" }),
        expect.objectContaining({ field: "aeSignature" }),
      ])
    )
  })

  it("locks once signed and submitted, with the signer and the date", async () => {
    const locked = await signedAndLocked()

    expect(locked.state).toBe("locked")

    const values = await revisedTdpValues(
      database,
      projectId,
      { id: locked.id, state: "locked", payload: locked.payload },
      undefined,
      1
    )

    expect(values.compiledBy).toBe("Kelvin Boateng")
    expect(values.signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("never gives the client the Native CAD Assembly row; staff see every row", async () => {
    const locked = await signedAndLocked(true)
    const client = await addPerson("Kwaku Ampofo", ["Client"])
    const pm = await addPerson("Ama Owusu", ["PM"])

    const descriptions = (payload: JsonObject) =>
      z
        .array(z.object({ description: z.string() }))
        .parse(payload.files)
        .map((row) => row.description)

    expect(
      descriptions(
        (
          await getRecord({
            ctx: { database, actor: client },
            input: { recordId: locked.id },
          })
        ).payload
      )
    ).toEqual([...revisedFiles.slice(0, 3), WELD_MAP.description])
    expect(
      descriptions(
        (
          await getRecord({
            ctx: { database, actor: pm },
            input: { recordId: locked.id },
          })
        ).payload
      )
    ).toEqual([...revisedFiles, WELD_MAP.description])

    const table = toolAsShown(d68, { client: true }).fields.find(
      (field) => field.key === "files"
    )

    expect(table?.type === "table" && table.fixedRows).toEqual(
      revisedFiles.slice(0, 3).map((description) => ({ description }))
    )
    expect(
      table?.type === "table" &&
        table.columns.find((column) => column.key === "format")
    ).toMatchObject({ placeholders: ["PDF", "Excel/CSV", "JPG"] })

    const clientPdf = JSON.stringify(
      (await recordContent(database, client, locked.id)).content
    )

    const staffPdf = JSON.stringify(
      (await recordContent(database, pm, locked.id)).content
    )

    expect(clientPdf).not.toContain(NATIVE_CAD_ASSEMBLY)
    expect(clientPdf).toContain("Final Bill of Materials")
    expect(clientPdf).toContain(WELD_MAP.description)
    expect(staffPdf).toContain(NATIVE_CAD_ASSEMBLY)
  })

  it("leaves out an internal row the person added, by its cell", () => {
    const fixed = revisedFiles.map((description) => ({ description }))

    expect(
      withoutInternalValues("D6.8", {
        files: [
          ...fixed,
          { description: "Weld map" },
          { description: NATIVE_CAD_ASSEMBLY },
        ],
      })
    ).toEqual({ files: [...fixed.slice(0, 3), { description: "Weld map" }] })

    const once = withoutInternalValues("D6.8", {
      files: [...fixed, { description: "Weld map" }],
    })

    expect(withoutInternalValues("D6.8", once)).toEqual(once)
  })

  it("refuses internal rows read from a column the table does not have", () => {
    expect(() =>
      defineTool({
        id: "X1",
        name: "Example",
        workbook: "wb06",
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            internalRows: { column: "nope", is: ["Secret"] },
            columns: [{ key: "note", label: "Note", type: "text" }],
          },
        ],
      })
    ).toThrow("nope is not a column of this table")
  })

  it("refuses internal rows on a table that names a fixed row by its place", () => {
    expect(() =>
      defineTool({
        id: "X1",
        name: "Example",
        workbook: "wb06",
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            fixedRows: [{ note: "Secret" }, { note: "Open" }],
            internalRows: { column: "note", is: ["Secret"] },
            notNeeded: [
              { row: 1, when: { tool: "D6.1", field: "sentTo", is: "x" } },
            ],
            columns: [{ key: "note", label: "Note", type: "text" }],
          },
        ],
      })
    ).toThrow("names no fixed row by its place")
  })

  it("prints every section in the PDF", async () => {
    const record = await save(await filled())

    const titles = sectionsOf(d68, record.payload).map(
      (section) => section.title
    )

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Package metadata",
        "2.0 Revised file inventory",
        "3.0 Obsolescence check",
        "4.0 Routing",
      ])
    )
  })
})
