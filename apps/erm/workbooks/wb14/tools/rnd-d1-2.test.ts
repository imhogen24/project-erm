import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { liveValues } from "@/lib/live-values"
import {
  NOT_PASSED,
  PASSED,
  RELEASE_APPROVED,
  SYSTEM_LOCKED,
  qualityGates,
  releaseToken,
} from "@/lib/stage-verification"
import { sectionsOf } from "@/server/pdf/record-document"
import {
  decideChange,
  requestChange,
} from "@imhogen/engine/change-requests/change-requests"
import { can } from "@imhogen/engine/permissions"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { updateRecord } from "@imhogen/engine/records/update-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { rndD12 } from "./rnd-d1-2"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let le: string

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

// The gates with the first `passed` TRUE and the rest FALSE, the FALSE ones
// with the LE's notes.
function gates(passed: number): JsonObject {
  return {
    gates: qualityGates.map(([sn, gate, threshold], index): JsonObject =>
      index < passed
        ? { sn, gate, threshold, status: PASSED }
        : {
            sn,
            gate,
            threshold,
            status: NOT_PASSED,
            variation: "Chrome finish reads as brushed steel",
            correctiveAction: "Swap to the polished chrome material",
          }
    ),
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
  await addRecord("D6.5.2")
  await addRecord("RND.D1.1")
})

afterAll(async () => {
  await database.pool.end()
})

describe("RND.D1.2 KeyShot stage verification", () => {
  it("opens once RND.D1.1 locks", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "RND.D1.2"
      )

    expect(await open()).toHaveLength(1)

    projectId = await addProject()
    await addRecord("D6.5.2")

    expect(await open()).toEqual([])
  })

  it("lets the LE write and lock it, the AE, PM, LD, HE, CR and IT/Admin read it, and the client not see it", async () => {
    const readers = [
      await addPerson("Assigned Engineer", ["AE"]),
      await addPerson("Project Manager", ["PM"]),
      await addPerson("Lead Draftsman", ["LD"]),
      await addPerson("Head of Engineering", ["HE"]),
      await addPerson("CR Checker", ["CR"]),
      await addPerson("System Admin", ["IT/Admin"]),
    ]

    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, le, projectId, "RND.D1.2", "write")).toBe(true)

    for (const reader of readers) {
      expect(await can(database, reader, projectId, "RND.D1.2", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "RND.D1.2", "write")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "RND.D1.2", "read")).toBe(
      false
    )
  })

  it("lists the five gates as fixed rows, each starting FALSE", () => {
    const [table] = rndD12.fields

    expect(table?.type === "table" && table.fixedRows?.length).toBe(5)
    expect(
      table?.type === "table" &&
        table.columns.find((column) => column.key === "status")?.startsAs
    ).toBe(NOT_PASSED)
  })

  it("counts the gates passed and approves the release at five, as they are set", () => {
    expect(liveValues("RND.D1.2", gates(0))).toEqual({
      verifiedSignals: 0,
      release: SYSTEM_LOCKED,
    })

    expect(liveValues("RND.D1.2", gates(3))).toEqual({
      verifiedSignals: 3,
      release: SYSTEM_LOCKED,
    })

    expect(liveValues("RND.D1.2", gates(5))).toEqual({
      verifiedSignals: 5,
      release: RELEASE_APPROVED,
    })
  })

  it("stamps a token of the lock day and a number from 1000 to 9999", () => {
    const day = new Date("2026-12-22T15:00:00Z")

    expect(releaseToken(day, 0)).toBe("RND-PASS-20261222-1000")
    expect(releaseToken(day, 0.9999)).toBe("RND-PASS-20261222-9999")
    expect(releaseToken(day)).toMatch(/^RND-PASS-20261222-[1-9]\d{3}$/)
  })

  it("refuses a submit while a gate is FALSE, naming it", async () => {
    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "RND.D1.2",
        cycle: 1,
        values: gates(3),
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
        field: "gates",
        message: "Every gate must be TRUE: 1.4, 1.5",
      }),
    ])
  })

  it("shows the AE the LE's notes and the count on the draft, with no token yet", async () => {
    const ae = await addPerson("Assigned Engineer", ["AE"])

    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "RND.D1.2",
        cycle: 1,
        values: gates(4),
      },
    })

    expect(await can(database, ae, projectId, "RND.D1.2", "read")).toBe(true)
    expect(record.payload.gates).toEqual(gates(4).gates)

    expect(
      await systemValuesOf(database, projectId, "RND.D1.2", record)
    ).toMatchObject({ verifiedSignals: 4, release: SYSTEM_LOCKED })
    expect(
      await systemValuesOf(database, projectId, "RND.D1.2", record)
    ).not.toHaveProperty("token")
  })

  it("locks on the LE's submit with every gate TRUE, stamping the token once, shown and in the PDF", async () => {
    const record = await saveDraft({
      ctx: { database, actor: le },
      input: {
        projectId,
        toolId: "RND.D1.2",
        cycle: 1,
        values: gates(5),
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: le },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("locked")
    expect(submitted.payload).toMatchObject({
      verifiedSignals: 5,
      release: RELEASE_APPROVED,
    })

    const token = submitted.payload.token

    expect(token).toMatch(/^RND-PASS-\d{8}-[1-9]\d{3}$/)

    const shown = await systemValuesOf(
      database,
      projectId,
      "RND.D1.2",
      submitted
    )

    expect(shown.token).toBe(token)

    const printed = sectionsOf(rndD12, { ...submitted.payload, ...shown })

    expect(JSON.stringify(printed)).toContain(String(token))
  })

  it("keeps the token when an approved change reopens it, hidden until it locks again", async () => {
    const pm = await addPerson("Project Manager", ["PM"])

    const draft = await saveDraft({
      ctx: { database, actor: le },
      input: { projectId, toolId: "RND.D1.2", cycle: 1, values: gates(5) },
    })

    const recordId = draft.id

    const submit = () =>
      submitRecord({ ctx: { database, actor: le }, input: { recordId } })

    const first = await submit()

    const request = await requestChange({
      ctx: { database, actor: le },
      input: { recordId, reason: "Gate 2 needs a second look" },
    })

    await decideChange({
      ctx: { database, actor: pm },
      input: { requestId: request.id, decision: { outcome: "approved" } },
    })

    const reopened = await updateRecord({
      ctx: { database, actor: le },
      input: { recordId, payload: gates(4) },
    })

    expect(reopened.state).toBe("draft")
    expect(
      await systemValuesOf(database, projectId, "RND.D1.2", reopened)
    ).not.toHaveProperty("token")

    await updateRecord({
      ctx: { database, actor: le },
      input: { recordId, payload: gates(5) },
    })

    const second = await submit()

    expect(second.state).toBe("locked")
    expect(second.payload.token).toBe(first.payload.token)
  })

  it("refuses a token written by a person, on a new draft and on a saved one", async () => {
    const written = { ...gates(5), token: "RND-PASS-20260101-1234" }

    const draft = await saveDraft({
      ctx: { database, actor: le },
      input: { projectId, toolId: "RND.D1.2", cycle: 1, values: gates(5) },
    })

    const onSaved = await refusal(
      updateRecord({
        ctx: { database, actor: le },
        input: { recordId: draft.id, payload: written },
      })
    )

    projectId = await addProject()
    await addRecord("D6.5.2")
    await addRecord("RND.D1.1")
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, 'LE')",
      [le, projectId]
    )

    const onNew = await refusal(
      saveDraft({
        ctx: { database, actor: le },
        input: { projectId, toolId: "RND.D1.2", cycle: 1, values: written },
      })
    )

    for (const errors of [onSaved, onNew]) {
      expect(errors).toEqual([expect.objectContaining({ field: "token" })])
    }
  })
})
