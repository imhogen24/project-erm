import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  ACCEPT,
  NO,
  REQUEST_REVISIONS,
  YES,
  declarationTerms,
  termKeys,
} from "@/lib/acceptance-form"
import { SendNotReadyError } from "@/server/acknowledgement/acknowledgement"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { recordContent } from "@/server/pdf/record-pdf"
import { can } from "@imhogen/engine/permissions"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { updateRecord } from "@imhogen/engine/records/update-record"
import { signaturesWaitingFor } from "@imhogen/engine/records/waiting-signatures"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  acceptanceFormStart,
  acceptanceFormValues,
  requestFurtherRevisions,
  sendAcceptanceForm,
} from "@/server/review/acceptance-form"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d610 } from "./d6-10"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let head: string

let client: string

let manager: string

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
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5) RETURNING id",
    [projectId, toolId, cycle, payload, "2027-01-06T09:00:00Z"]
  )

  return rows[0]!.id
}

// Workbook 6 locked up to D6.8 at `version`, and D6.9 too unless `withD69`
// is false.
async function unblocked(withD69 = true, version = "v2.0") {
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
    "D6.7",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D6.8", { newVersion: version })

  if (withD69) {
    await addRecord("D6.9")
  }
}

async function start(cycle = 1) {
  return saveDraft({
    ctx: { database, actor: head },
    input: {
      projectId,
      toolId: "D6.10",
      cycle,
      values: await acceptanceFormStart(database, projectId, cycle),
    },
  })
}

async function sent(cycle = 1) {
  const record = await start(cycle)

  return sendAcceptanceForm(database, head, record.id)
}

// The HE's own answers, changed by `values`, as the form saves them.
async function edit(recordId: string, values: JsonObject) {
  const { payload } = await getRecord({
    ctx: { database, actor: head },
    input: { recordId },
  })

  const own = Object.fromEntries(
    ["signatory", ...termKeys, "vaultSaved"].flatMap((key) =>
      payload[key] === undefined ? [] : [[key, payload[key]!]]
    )
  )

  return updateRecord({
    ctx: { database, actor: head },
    input: { recordId, payload: { ...own, ...values } },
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

async function titlesFor(person: string) {
  return (await listNotifications(database, person)).map((each) => each.title)
}

async function open() {
  return availableTools(database, projectId)
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  projectId = await addProject()
  head = await addPerson("Yaw Mensah", ["HE"])
  client = await addPerson("Efua Client", ["Client"])
  manager = await addPerson("Abena Manager", ["PM"])

  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.10 delivery & acceptance form", () => {
  it("opens in round 1 once D6.9 locks, in the Client feedback folder, never on Tier 3", async () => {
    const d610Open = async () =>
      (await open()).filter((each) => each.toolId === "D6.10")

    projectId = await addProject()
    await unblocked(false)

    expect(await d610Open()).toEqual([])

    await addRecord("D6.9")

    expect(await d610Open()).toEqual([{ toolId: "D6.10", cycle: 1 }])

    expect(wb06.tools.find((rule) => rule.tool === "D6.10")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await d610Open()).toEqual([])
  })

  it("lets the HE write it; the client, PM, LE, AE and CR read it; nobody else sees it", async () => {
    expect(await can(database, head, projectId, "D6.10", "write")).toBe(true)
    expect(await can(database, client, projectId, "D6.10", "read")).toBe(true)

    for (const role of ["PM", "LE", "AE", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.10", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.10", "write")).toBe(
        false
      )
    }

    const outsider = await addPerson("Reader LD", ["LD"])

    expect(await can(database, outsider, projectId, "D6.10", "read")).toBe(
      false
    )
  })

  it("starts with the sheet's terms on the round's D6.8 version and previews D6.8", async () => {
    const values = await acceptanceFormStart(database, projectId, 1)

    expect(values.term1).toBe(declarationTerms("v2.0")[0])
    expect(values.term1).toContain("Version v2.0,")

    const preview = d610.fields.find((field) => field.key === "referenceTdp")

    expect(preview?.type === "pdfPreview" && preview.source).toEqual({
      tool: "D6.8",
    })

    expect(
      await acceptanceFormValues(database, projectId, null, 1)
    ).toMatchObject({
      projectName: "Meat Slicer",
      leadPm: "Abena Manager",
      tdpVersion: "D6.8 v2.0",
    })
  })

  it("will not send without a signatory, and only the HE saves it", async () => {
    const record = await start()

    await edit(record.id, { signatory: "" })

    await expect(
      sendAcceptanceForm(database, head, record.id)
    ).rejects.toBeInstanceOf(SendNotReadyError)

    await expect(
      updateRecord({
        ctx: { database, actor: client },
        input: { recordId: record.id, payload: { signatory: "Someone" } },
      })
    ).rejects.toThrow()
  })

  it("Send asks the client to sign and fixes the declaration", async () => {
    const record = await start()

    await edit(record.id, {
      signatory: "Efua Client",
      term2: "2. Every revision is in.",
    })

    const done = await sendAcceptanceForm(database, head, record.id)

    expect(done.state).toBe("draft")
    expect(done.payload.dateDispatched).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(await titlesFor(client)).toContain(
      "D6.10 is waiting for your signature"
    )
    expect(
      (await signaturesWaitingFor(database, client)).get(projectId)
    ).toEqual(["D6.10"])

    expect(
      await refusal(edit(record.id, { term2: "2. Changed after sending." }))
    ).toEqual([expect.objectContaining({ field: "term2" })])

    await expect(sendAcceptanceForm(database, head, record.id)).rejects.toThrow(
      "already been sent"
    )
  })

  it("asks for revisions with a reason, which locks D6.10 and opens round 2's D6.1 for the PM", async () => {
    const record = await sent()

    expect(
      await refusal(requestFurtherRevisions(database, client, record.id, " "))
    ).toEqual([expect.objectContaining({ field: "revisionReason" })])

    await expect(
      requestFurtherRevisions(database, head, record.id, "Not the client")
    ).rejects.toThrow("Only the client")

    const locked = await requestFurtherRevisions(
      database,
      client,
      record.id,
      "The hopper still clashes with the frame"
    )

    expect(locked.state).toBe("locked")
    expect(locked.payload.decision).toBe(REQUEST_REVISIONS)
    expect(locked.payload.revisionReason).toBe(
      "The hopper still clashes with the frame"
    )
    expect(await open()).toContainEqual({ toolId: "D6.1", cycle: 2 })

    for (const person of [manager, head]) {
      expect(
        (await titlesFor(person)).some((title) => title.startsWith("D6.10"))
      ).toBe(true)
    }

    // Round 1's records stay readable under their round.
    expect(
      (
        await getRecord({
          ctx: { database, actor: manager },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("locked")

    const pdf = JSON.stringify(
      (await recordContent(database, manager, record.id)).content
    )

    expect(pdf).toContain(REQUEST_REVISIONS)
    expect(pdf).toContain("The hopper still clashes with the frame")
  })

  it("the client signs, then the HE answers Yes and countersigns, which locks D6.10 and ends the rounds", async () => {
    const record = await sent()

    await expect(
      signField({
        ctx: { database, actor: head },
        input: { recordId: record.id, fieldKey: "heSignature" },
      })
    ).rejects.toThrow()

    await signField({
      ctx: { database, actor: client },
      input: { recordId: record.id, fieldKey: "clientSignature" },
    })

    expect(await titlesFor(head)).toContain(
      "D6.10 is waiting for your signature"
    )
    await expect(
      requestFurtherRevisions(database, client, record.id, "Too late")
    ).rejects.toThrow("signed")

    await edit(record.id, { vaultSaved: NO })

    expect(
      await refusal(
        signField({
          ctx: { database, actor: head },
          input: { recordId: record.id, fieldKey: "heSignature" },
        })
      )
    ).toEqual([expect.objectContaining({ field: "vaultSaved" })])

    await edit(record.id, { vaultSaved: YES })

    const locked = await signField({
      ctx: { database, actor: head },
      input: { recordId: record.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      (await open()).some((each) => each.toolId === "D6.1" && each.cycle === 2)
    ).toBe(false)

    const values = await acceptanceFormValues(
      database,
      projectId,
      { id: locked.id, state: "locked", payload: locked.payload },
      1
    )

    expect(values.decision).toBe(ACCEPT)
    expect(values.clientSignedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(values.heSignedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const pdf = JSON.stringify(
      (await recordContent(database, manager, record.id)).content
    )

    expect(pdf).toContain("Client Authorized Signature")
    expect(pdf).toContain("Efua Client")
    expect(pdf).toContain("Yaw Mensah")
    expect(pdf).toContain(ACCEPT)
    expect(pdf).toContain("CAD Lock")
  })
})
