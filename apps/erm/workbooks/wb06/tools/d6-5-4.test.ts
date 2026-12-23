import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { startedValue } from "@imhogen/ui/lib/starts-from"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d654 } from "./d6-5-4"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let ld: string

let he: string

let transport: FakeTransport

async function addProject(track = "Tier_1") {
  const requestId = `QAR-${Math.round(Math.random() * 1e12)}`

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

// D6.5.3's components, as the LD's list of drawings.
const tracker: JsonObject = {
  components: [
    { componentName: "FR023:1" },
    { componentName: "Disc 152F-406" },
  ],
}

// P6.2 to D6.5.3 locked, which opens D6.5.4, unless `withD653` is false.
async function unblocked(withD653 = true) {
  for (const toolId of ["P6.2", "D6.5.1", "D6.5.2a", "D6.5.2"]) {
    await addRecord(toolId, {})
  }

  if (withD653) {
    await addRecord("D6.5.3", tracker)
  }
}

function check(
  drawing: string,
  focusArea: string,
  assessment: "Pass" | "Fail",
  issueStatus = assessment === "Pass" ? "Closed" : "Pending Fix"
): JsonObject {
  return {
    reviewDate: "2026-12-10",
    drawing,
    focusArea,
    assessment,
    errors: assessment === "Pass" ? "Views are logical." : "Missing length.",
    action: assessment === "Pass" ? "None" : "Add 1250mm datum.",
    issueStatus,
  }
}

// The sheet's three sample checks, the Fail `failStatus`.
function sample(failStatus = "Pending Fix"): JsonObject {
  return {
    checks: [
      check("FR023:1", "1. View Arrangements", "Pass"),
      check("FR023:1", "2. Dimensional Accuracy", "Fail", failStatus),
      check("Disc 152F-406", "2. Dimensional Accuracy", "Pass"),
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

  transport = createFakeTransport()
  projectId = await addProject()
  ld = await addPerson("Nii Lamptey", ["LD"])
  he = await addPerson("Head of Engineering", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.5.4 final QA and drawing review", () => {
  it("opens on Tier 1 once D6.5.3 locks, last in the Drafting folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.5.4"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.5.3", tracker)

    expect(await open()).toHaveLength(1)

    const drafting = wb06.tools.filter((each) => each.folder === "drafting")

    expect(drafting.at(-1)?.tool).toBe("D6.5.4")

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LD write it and only the HE approve it; the LE, client, PM, AE and CR read it", async () => {
    const le = await addPerson("Lead Engineer", ["LE"])

    const readers = [
      le,
      await addPerson("Client Contact", ["Client"]),
      await addPerson("Project Manager", ["PM"]),
      await addPerson("Assigned Engineer", ["AE"]),
      await addPerson("CR Checker", ["CR"]),
    ]

    expect(await can(database, ld, projectId, "D6.5.4", "write")).toBe(true)
    expect(await can(database, he, projectId, "D6.5.4", "approve")).toBe(true)

    for (const reader of readers) {
      expect(await can(database, reader, projectId, "D6.5.4", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "D6.5.4", "approve")).toBe(
        false
      )
      expect(await can(database, reader, projectId, "D6.5.4", "write")).toBe(
        false
      )
    }
  })

  it("starts a Pass's Issue Status as Closed and a Fail's as Pending Fix", () => {
    const status = d654.fields[0]?.type === "table" && d654.fields[0].columns[6]
    const startsFrom = status && "startsFrom" in status && status.startsFrom

    if (!startsFrom) throw new Error("Issue Status has no starting value")

    expect(startedValue(startsFrom, "Pass", [])).toBe("Closed")
    expect(startedValue(startsFrom, "Fail", [])).toBe("Pending Fix")
    expect(startedValue(startsFrom, "", [])).toBe("")
  })

  it("signs each row with the initials of whoever first logged it, and keeps them", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ld },
      input: {
        projectId,
        toolId: "D6.5.4",
        cycle: 1,
        values: sample(),
      },
    })

    // SAFETY: the tool's checks field is a table, saved as an array of rows.
    const rows = record.payload.checks as JsonObject[]

    expect(rows.map((row) => row.auditor)).toEqual(["NL", "NL", "NL"])

    // Another LD saves: the logged rows stay NL, a row sent with initials
    // the record never held and a new row are signed by them.
    const other = await addPerson("Kofi Mensah", ["LD"])

    const kept = await saveDraft({
      ctx: { database, actor: other },
      input: {
        projectId,
        toolId: "D6.5.4",
        cycle: 1,
        values: {
          checks: [
            rows[0]!,
            { ...rows[1], auditor: "XY" },
            check("Disc 152F-406", "5. Title Block", "Pass"),
          ],
        },
        expectedUpdatedAt: record.updatedAt,
      },
    })

    // SAFETY: the tool's checks field is a table, saved as an array of rows.
    const keptRows = kept.payload.checks as JsonObject[]

    expect(keptRows.map((row) => row.auditor)).toEqual(["NL", "KM", "KM"])
  })

  it("refuses a submit while a Fail is still Pending Fix, naming the drawing and focus area", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ld },
      input: {
        projectId,
        toolId: "D6.5.4",
        cycle: 1,
        values: sample(),
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ld, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "checks",
        row: 1,
        message: "FR023:1, 2. Dimensional Accuracy: Still Pending Fix",
      }),
    ])
  })

  it("submits once every issue is Closed, tells the HE, who sends it back or approves, which locks it", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ld },
      input: {
        projectId,
        toolId: "D6.5.4",
        cycle: 1,
        values: sample("Closed"),
      },
    })

    const le = await addPerson("Lead Engineer", ["LE"])

    const submitted = await submitRecord({
      ctx: { database, actor: ld, transport },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")

    const notes = await listNotifications(database, he)

    expect(notes.some((note) => note.kind === "approval_needed")).toBe(true)

    // The LE holds RA too, but only the HE approves, so only the HE is told.
    expect(await listNotifications(database, le)).toEqual([])

    const sentBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, reason: "Recheck the title block." },
    })

    expect(sentBack.state).toBe("draft")

    const resubmitted = await submitRecord({
      ctx: { database, actor: ld, transport },
      input: { recordId: submitted.id },
    })

    const approved = await approveRecord({
      ctx: { database, actor: he },
      input: { recordId: resubmitted.id },
    })

    expect(approved.state).toBe("locked")
  })

  it("colours Pass green and Fail red in the PDF", () => {
    const [section] = sectionsOf(d654, sample())

    expect(section?.kind === "table" && section.tones?.[3]).toEqual({
      Pass: "good",
      Fail: "bad",
    })
    expect(section?.kind === "table" && section.rows[1]?.[3]).toBe("Fail")
  })
})
