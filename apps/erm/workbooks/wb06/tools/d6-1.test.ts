import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { BILL_OF_MATERIALS, startingFiles } from "@/lib/delivery-transmittal"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import type { FormValues } from "@imhogen/engine/fields/values"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import type { Storages } from "@imhogen/engine/files/storage"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { clientEmailOf } from "@/server/records/client-email"
import { cyclesOf } from "@imhogen/engine/records/cycles"
import { recordClientOpened } from "@imhogen/engine/records/record-opened"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  deliveryTransmittalStart,
  sendDeliveryTransmittal,
} from "@/server/review/delivery-transmittal"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d61 } from "./d6-1"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const CLIENT_EMAIL = "kwaku@asantemills.test"

let projectId: string

let pm: string

let transport: FakeTransport

// Stands in for UploadThing: the file's bytes are its key.
const storage: Storages = {
  uploadthing: {
    signedLink: async (key) => `https://signed.example/${key}`,
    read: async (key) => Buffer.from(`%PDF ${key}`),
    write: async (name) => `made-${name}`,
    remove: async () => undefined,
  },
}

async function addProject(track = "Tier_1") {
  const requestId = `TDP-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
  )

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, project_id, submission) VALUES ($1, $2, $3, $4)",
    [
      requestId,
      track,
      rows[0]!.id,
      {
        organization_name: "Asante Mills",
        contact_person: "Kwaku Ampofo",
        email: CLIENT_EMAIL,
      },
    ]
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

// P6.2 to D6.5.4 locked, which opens D6.1, unless `withD654` is false.
async function unblocked(withD654 = true) {
  for (const toolId of ["P6.2", "D6.5.1", "D6.5.2a", "D6.5.2", "D6.5.3"]) {
    await addRecord(toolId)
  }

  if (withD654) {
    await addRecord("D6.5.4")
  }
}

// A file uploaded on the project, as the PM's upload records it.
async function addFile(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, 'application/pdf', $3, $4) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, pm, projectId]
  )

  return fileReference(rows[0]!.id)
}

// The package with the drawing and renders attached, the bill of materials
// left out, and each row's QA answer.
async function filled(qa = ["Yes", "Yes", "Yes"]): Promise<JsonObject> {
  const start = await deliveryTransmittalStart(database, projectId)

  return {
    ...start,
    tdp: [
      {
        description: startingFiles[0]!,
        format: "Watermarked PDF",
        attachment: await addFile("general-arrangement.pdf"),
        qaVerified: qa[0]!,
      },
      {
        description: startingFiles[1]!,
        format: "PDF",
        attachment: await addFile("renders.pdf"),
        qaVerified: qa[1]!,
      },
      { description: BILL_OF_MATERIALS, qaVerified: qa[2]! },
    ],
  }
}

async function draftWith(values: JsonObject, expectedUpdatedAt?: Date) {
  return saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D6.1",
      cycle: 1,
      values,
      expectedUpdatedAt,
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

function send(recordId: string) {
  return sendDeliveryTransmittal(database, pm, recordId, {
    transport,
    storage,
    now: new Date("2027-04-18T10:00:00Z"),
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  transport = createFakeTransport()
  projectId = await addProject()
  pm = await addPerson("Ama Owusu", ["PM"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.1 client delivery transmittal", () => {
  it("opens round 1 on Tier 1 once D6.5.4 locks, in the Client feedback folder below Drafting, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.1"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.5.4")

    expect(await open()).toEqual([{ toolId: "D6.1", cycle: 1 }])

    expect(wb06.folders?.map((folder) => folder.id)).toEqual([
      "drafting",
      "client-feedback",
    ])
    expect(wb06.tools.find((rule) => rule.tool === "D6.1")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write it; the LE, CR and client read it; nobody approves it", async () => {
    const readers = [
      await addPerson("Lead Engineer", ["LE"]),
      await addPerson("CR Checker", ["CR"]),
      await addPerson("Client Contact", ["Client"]),
    ]

    expect(await can(database, pm, projectId, "D6.1", "write")).toBe(true)
    expect(await can(database, pm, projectId, "D6.1", "approve")).toBe(false)

    for (const reader of readers) {
      expect(await can(database, reader, projectId, "D6.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.1", "write")).toBe(
        false
      )
    }

    const outsider = await addPerson("Assigned Engineer", ["AE"])

    expect(await can(database, outsider, projectId, "D6.1", "read")).toBe(false)
  })

  it("starts on the client's email, the sheet's three files and the script with the client, project and PM filled in", async () => {
    const start = await deliveryTransmittalStart(database, projectId)

    expect(start.sentTo).toBe(CLIENT_EMAIL)
    expect(start.tdp).toEqual(
      startingFiles.map((description) => ({ description }))
    )
    expect(start.script).toContain("Dear Asante Mills")
    expect(start.script).toContain("initial design phase for Meat Slicer.")
    expect(start.script).toContain("Ama Owusu | Lead Project Manager")
  })

  it("refuses Send while a file is not QA verified, naming it, or a drawing has no file", async () => {
    const unverified = await draftWith(await filled(["Yes", "No", "Yes"]))

    expect(await refusal(send(unverified.id))).toEqual([
      expect.objectContaining({
        field: "tdp",
        message: expect.stringContaining("3D Renderings / Concept Visuals"),
      }),
    ])

    const values = await filled()
    // SAFETY: the start's tdp is a table, an array of rows.
    const rows = values.tdp as JsonObject[]

    const missing = await draftWith(
      {
        ...values,
        tdp: [
          { description: startingFiles[0]!, qaVerified: "Yes" },
          ...rows.slice(1),
        ],
      },
      unverified.updatedAt
    )

    expect(await refusal(send(missing.id))).toEqual([
      expect.objectContaining({ field: "tdp", row: 0, column: "attachment" }),
    ])
    expect(transport.sent).toEqual([])
  })

  it("refuses Send when an attached file is no longer on the project", async () => {
    const draft = await draftWith(await filled())

    await database.pool.query("DELETE FROM files WHERE name = 'renders.pdf'")

    await expect(send(draft.id)).rejects.toThrow("upload the missing one again")
    expect(transport.sent).toEqual([])
  })

  it("emails the client the script with every attached file, locks D6.1 and fills in the dispatch", async () => {
    const draft = await draftWith(await filled())
    const sent = await send(draft.id)

    expect(sent.state).toBe("locked")
    expect(sent.payload).toMatchObject({
      dateSent: "2027-04-18",
      sentBy: "Ama Owusu",
      emailSent: `Sent 18 Apr 2027, 10:00 to ${CLIENT_EMAIL}, with 2 files`,
    })

    expect(transport.sent).toHaveLength(1)

    const email = transport.sent[0]!

    expect(email.to).toBe(CLIENT_EMAIL)
    expect(email.subject).toBe(
      "Technical Data Package for review - Meat Slicer"
    )
    expect(email.text).toContain("Dear Asante Mills")
    expect(email.attachments?.map((file) => file.filename)).toEqual([
      "general-arrangement.pdf",
      "renders.pdf",
    ])

    // Pressed again, nothing more goes.
    await expect(send(draft.id)).rejects.toThrow("already been sent")
    expect(transport.sent).toHaveLength(1)
  })

  it("keeps the client's first open of the sent package as Yes with the date; nobody else's", async () => {
    const client = await addPerson("Client Contact", ["Client"])
    const draft = await draftWith(await filled())

    expect(
      await recordClientOpened({
        ctx: { database, actor: client },
        input: { recordId: draft.id },
      })
    ).toBe(false)

    const sent = await send(draft.id)

    expect(
      await recordClientOpened({
        ctx: { database, actor: pm },
        input: { recordId: sent.id },
      })
    ).toBe(false)
    expect(
      await recordClientOpened({
        ctx: { database, actor: client },
        input: { recordId: sent.id, now: new Date("2027-04-19T08:00:00Z") },
      })
    ).toBe(true)
    expect(
      await recordClientOpened({
        ctx: { database, actor: client },
        input: { recordId: sent.id, now: new Date("2027-04-20T08:00:00Z") },
      })
    ).toBe(false)

    const { rows } = await database.pool.query<{ payload: JsonObject }>(
      "SELECT payload FROM tool_records WHERE id = $1",
      [sent.id]
    )

    expect(rows[0]!.payload.accessConfirmed).toBe("Yes, 19 Apr 2027")
  })

  it("shows the client the email with each attached file, named by its row", async () => {
    const sent = await send((await draftWith(await filled())).id)

    const email = await clientEmailOf(database, {
      tool: d61,
      // SAFETY: a saved payload holds what the form holds.
      values: sent.payload as FormValues,
      projectName: "Meat Slicer",
      preparedBy: null,
      previews: {},
      recordId: sent.id,
    })

    expect(email?.subject).toBe(
      "Technical Data Package for review - Meat Slicer"
    )
    expect(email?.attachments.map((file) => [file.label, file.name])).toEqual([
      [startingFiles[0], "general-arrangement.pdf"],
      [startingFiles[1], "renders.pdf"],
    ])
  })

  it("names its record Round 1", async () => {
    const draft = await draftWith(await filled())

    const cycles = await cyclesOf(database, projectId, "D6.1", {
      cycle: 1,
      missing: ["already started"],
    })

    expect(cycles).toEqual([{ cycle: 1, label: "Round 1", state: draft.state }])
  })

  it("prints every section in the PDF", async () => {
    const sent = await send((await draftWith(await filled())).id)

    const titles = sectionsOf(d61, sent.payload).map((section) => section.title)

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Dispatch metadata",
        "Technical Data Package (TDP) contents",
        "3.0 Standard transmittal script",
        "4.0 Dispatch tracking",
      ])
    )
  })
})
