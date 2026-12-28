import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { packageStart } from "@/server/documentation/technical-data-package"
import { recordUpload } from "@imhogen/engine/files/uploads"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { previewStates } from "@/server/pdf/previews"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { toolStatus } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let ae: string

let le: string

let he: string

async function addProject(track: "Tier_1" | "Tier_3" = "Tier_1") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`, track]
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
    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
}

async function lockUpTo(project: string, tools: string[]) {
  for (const tool of tools) {
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', '{}', now())",
      [project, tool]
    )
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

const today = new Date().toISOString().slice(0, 10)

const pdf = "https://files.imhogen.test/manual.pdf"

// The five deliverables, each Included and Verified, with a file on the
// three rows that take an upload.
function rows(
  change: (row: JsonObject, index: number) => JsonObject = (row) => row
) {
  // SAFETY: packageStart builds the table as a list of rows.
  return (packageStart("Fiifi Acquah").deliverables as JsonObject[]).map(
    (row, index) =>
      change(
        {
          ...row,
          ...([1, 3, 4].includes(index) && { file: pdf }),
          included: "Yes",
          verification: "Verified",
        },
        index
      )
  )
}

async function submitD103(values: JsonObject) {
  const { rows: found } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D10.3'",
    [projectId]
  )

  const existing =
    found[0] &&
    (await getRecord({
      ctx: { database, actor: ae },
      input: { recordId: found[0].id },
    }))

  const saved = await saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "D10.3",
      cycle: 1,
      values: {
        compiledBy: "Fiifi Acquah",
        compilationDate: today,
        deliveryMethod: "Secure USB",
        deliverables: rows(),
        cadExcluded: "Yes",
        financeExcluded: "Yes",
        ready: "Yes",
        ...values,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })

  return submitRecord({
    ctx: { database, actor: ae },
    input: { recordId: saved.id },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  ae = await addPerson("Fiifi Acquah", ["AE"])
  le = await addPerson("Kojo Mensah", ["LE"])
  he = await addPerson("Yaw Darko", ["HE"])

  // D10.2 locked: D10.3 opens.
  await lockUpTo(projectId, ["D7.7", "D8.6", "D9.7", "D9.8", "D10.1", "D10.2"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("D10.3 Final Technical Data Package Manifest", () => {
  it("opens after D10.2 locks, starting on the AE and the five deliverables", async () => {
    expect(await toolStatus(database, projectId, "D10.3")).toMatchObject({
      missing: [],
    })
    expect(packageStart("Fiifi Acquah")).toMatchObject({
      compiledBy: "Fiifi Acquah",
      deliverables: expect.arrayContaining([
        { sn: "2.3", description: "Final QA Release Certificate" },
      ]),
    })
  })

  it("previews the brief and Pr-Set and the certificate, by the project's tier", async () => {
    const tool = tools.getTool("D10.3")!

    const tier1 = await previewStates(database, ae, projectId, tool)

    expect(
      Object.fromEntries(
        Object.entries(tier1).map(([key, state]) => [key, state.name])
      )
    ).toEqual({
      "deliverables.0.file": "D1.15 Project Brief & Draft Budget",
      "deliverables.0.file#2": "P1.6 Master Design Specification",
      "deliverables.2.file": "D9.7 Final QA Release Certificate",
    })

    const tier3 = await addProject("Tier_3")

    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, 'AE')",
      [ae, tier3]
    )

    expect(
      Object.keys(await previewStates(database, ae, tier3, tool)).sort()
    ).toEqual(["deliverables.0.file", "deliverables.2.file"])
    expect(
      (await previewStates(database, ae, tier3, tool))["deliverables.0.file"]
        ?.name
    ).toMatch(/^T3\.D1\.15a /)
  })

  it("refuses submit while an upload is missing, but never asks for a file on a previewed row", async () => {
    expect(
      await refusal(
        submitD103({
          deliverables: rows((row, index) =>
            index === 1
              ? Object.fromEntries(
                  Object.entries(row).filter(([key]) => key !== "file")
                )
              : row
          ),
        })
      )
    ).toEqual([
      {
        field: "deliverables",
        row: 1,
        column: "file",
        message: "2.2: Required",
      },
    ])
  })

  it("refuses submit while a row isn't Included and Verified, or 3.0 or 4.0 is No", async () => {
    expect(
      await refusal(
        submitD103({
          deliverables: rows((row, index) =>
            index === 3
              ? { ...row, included: "No", verification: "Not verified" }
              : row
          ),
          financeExcluded: "No",
          ready: "No",
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: "Every document must be Included in the package: 2.4",
        }),
        expect.objectContaining({
          message: "Every document must be Verified: 2.4",
        }),
        {
          field: "financeExcluded",
          message: "Leave the internal financial documents out of the package",
        },
        {
          field: "ready",
          message: "Answer Yes once the package is ready for handover",
        },
      ])
    )
  })

  it("takes only a PDF of its own project as an upload, also from a request made by hand", async () => {
    const addFile = async (contentType: string, project = projectId) => {
      const { rows: added } = await database.pool.query<{ id: string }>(
        "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, 'manual', 2048, $2, $3, $4) RETURNING id",
        [`key-${crypto.randomUUID()}`, contentType, ae, project]
      )

      return `file:${added[0]!.id}`
    }

    const saveWith = (file: string) =>
      submitD103({
        deliverables: rows((row, index) =>
          index === 3 ? { ...row, file } : row
        ),
      })

    const refusedThere = [
      {
        field: "deliverables",
        row: 3,
        column: "file",
        message: "Upload a PDF file.",
      },
    ]

    expect(await refusal(saveWith(await addFile("image/png")))).toEqual(
      refusedThere
    )
    expect(
      await refusal(
        saveWith(await addFile("application/pdf", await addProject()))
      )
    ).toEqual(refusedThere)
    expect(await refusal(saveWith(`file:${crypto.randomUUID()}`))).toEqual(
      refusedThere
    )

    const { rows: kept } = await database.pool.query(
      "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D10.3'",
      [projectId]
    )

    expect(kept).toEqual([])
    expect((await saveWith(await addFile("application/pdf"))).state).toBe(
      "submitted"
    )
  })

  it("takes a PDF that the browser gave no type", async () => {
    const { id } = await recordUpload(
      database,
      ae,
      {
        key: `key-${crypto.randomUUID()}`,
        name: "manual.pdf",
        size: 2048,
        contentType: "pdf",
      },
      projectId
    )

    const saved = await submitD103({
      deliverables: rows((row, index) =>
        index === 3 ? { ...row, file: `file:${id}` } : row
      ),
    })

    expect(saved.state).toBe("submitted")
  })

  it("goes to the LE, then the HE, whose signature locks it", async () => {
    const submitted = await submitD103({})

    expect(
      (await listNotifications(database, le, { unreadOnly: true })).map(
        (each) => each.kind
      )
    ).toContain("signature_needed")

    const leSigned = await signField({
      ctx: { database, actor: le },
      input: { recordId: submitted.id, fieldKey: "leSignature" },
    })

    expect(leSigned.state).toBe("submitted")
    expect(
      (await listNotifications(database, he, { unreadOnly: true })).length
    ).toBeGreaterThan(0)

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: leSigned.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D10.3", locked)
    ).toMatchObject({ clientOrganization: "Meat Slicer", signedDate: today })
  })
})
