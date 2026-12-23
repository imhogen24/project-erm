import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { designBriefStart } from "@/lib/design-brief"
import { rowNumber, serialOf } from "@imhogen/engine/fields/fixed-rows"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { withPeopleOptions } from "@imhogen/engine/records/people-options"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { p11 } from "./p1-1"

const database = createTestDatabase()

tools.registerTool(p11)

const before = {
  wb01: ["D1.14", "D1.15", "T3.D1.15a", "D1.16"],
  wb02: ["D2.1", "D2.2", "D2.6", "D2.12", "D2.14"],
  wb03: ["D3.10"],
  wb04: ["D4.8"],
}

registerTestTools(before)

loadUnorderedWorkflow({ ...before, wb05: ["P1.1"] })

let projectId: string

let le: string

let pm: string

let he: string

let transport: FakeTransport

async function addProject(track = "Tier_1") {
  const requestId = `${track}-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ($1, $2, $3) RETURNING id",
    ["Rice Mill", requestId, track]
  )

  return rows[0]!.id
}

// A person holding `held` on the project and, but for Client, as company
// roles.
async function addPerson(name: string, held: Role[]) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase().replace(" ", ".")}@imhogen.test`]
  )

  for (const role of held) {
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
      [rows[0]!.id, projectId, role]
    )

    if (role === "Client") {
      continue
    }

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

// Everything before P1.1, with D4.8 locked unless `withBaseline` is
// false.
async function unblocked(withBaseline = true) {
  for (const toolId of [
    "D1.14",
    "D1.15",
    "D1.16",
    "D2.1",
    "D2.2",
    "D2.6",
    "D2.12",
    "D2.14",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withBaseline) {
    await addRecord("D4.8")
  }
}

async function openBrief() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P1.1"
  )
}

function ready(values: JsonObject = {}): JsonObject {
  return {
    problemStatement: "Paddy is hulled by hand, slowly and with stones left in",
    primaryObjective: "Mill 1 tonne of paddy an hour, free of stones",
    systemDescription: "A huller, a destoner and a polisher on one frame",
    stakeholders: designBriefStart().stakeholders!,
    assumptions: [
      { assumption: "Mains power is steady", impactIfWrong: "A generator" },
    ],
    preparedName: "Kwame Boateng",
    reviewedName: "Ama Owusu",
    approvedName: "Yaw Asante",
    ...values,
  }
}

async function draft(values = ready(), earlier?: ToolRecord) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P1.1",
      cycle: 1,
      values,
      ...(earlier && { expectedUpdatedAt: earlier.updatedAt }),
    },
  })
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors.map((each) => each.message)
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
  le = await addPerson("Kwame Boateng", ["LE"])
  pm = await addPerson("Ama Owusu", ["PM"])
  he = await addPerson("Yaw Asante", ["HE"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("P1.1 design brief", () => {
  it("opens on Tier 1 once D4.8 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openBrief()).toEqual([])

    await addRecord("D4.8")

    expect(await openBrief()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openBrief()).toEqual([])
  })

  it("lets the LE write it, the PM and HE approve it, and the client, AE, QA and CR read it", async () => {
    expect(await can(database, le, projectId, "P1.1", "write")).toBe(true)
    expect(await can(database, pm, projectId, "P1.1", "write")).toBe(false)
    expect(await can(database, pm, projectId, "P1.1", "approve")).toBe(true)
    expect(await can(database, he, projectId, "P1.1", "approve")).toBe(true)

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P1.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P1.1", "write")).toBe(
        false
      )
    }

    const fo = await addPerson("Kofi Mensah", ["FO"])

    expect(await can(database, fo, projectId, "P1.1", "read")).toBe(false)
  })

  it("starts on six stakeholders, the fixed constraints and metrics, and one assumption", () => {
    expect(designBriefStart()).toEqual({
      stakeholders: [
        { stakeholder: "User" },
        { stakeholder: "Client" },
        { stakeholder: "Manufacturer" },
        { stakeholder: "Maintenance" },
        { stakeholder: "Designer" },
        { stakeholder: "Regulator" },
      ],
    })

    const table = (key: string) => {
      const field = p11.fields.find((each) => each.key === key)

      if (field?.type !== "table") {
        throw new Error(`${key} is not a table`)
      }

      return field
    }

    expect(table("constraints").prefilledRows).toHaveLength(7)
    expect(table("successMetrics").prefilledRows).toEqual([
      "Performance",
      "Efficiency",
      "Safety",
      "Cost",
    ])
    expect(table("assumptions").startsWithRow).toBe(true)
  })

  it("numbers the assumptions 1, 2, 3 with no prefix", () => {
    const assumptions = p11.fields.find((each) => each.key === "assumptions")

    if (assumptions?.type !== "table") {
      throw new Error("assumptions is not a table")
    }

    const sn = assumptions.columns[0]!

    expect([0, 1, 2].map((index) => rowNumber(sn, index))).toEqual([
      "1",
      "2",
      "3",
    ])
    expect(serialOf("2", 2)).toBe("2.3")
  })

  it("lists everyone on the project in each approval Name", async () => {
    await addPerson("Efua Mensah", ["AE"])

    const shown = await withPeopleOptions(database, p11, projectId)
    const name = shown.fields.find((each) => each.key === "preparedName")

    expect(name?.type === "select" && name.options).toEqual([
      "Ama Owusu",
      "Efua Mensah",
      "Kwame Boateng",
      "Yaw Asante",
    ])
  })
})

describe("submitting and signing", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("refuses a submit without the problem, objective, system or names", async () => {
    const missing = await draft(
      Object.fromEntries(
        Object.entries(ready()).filter(
          ([key]) =>
            ![
              "problemStatement",
              "primaryObjective",
              "systemDescription",
              "approvedName",
            ].includes(key)
        )
      )
    )

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: missing.id },
      })
    )

    expect(said.length).toBeGreaterThanOrEqual(4)
  })

  it("is signed by the LE, then the PM, then the HE, which locks it", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft()).id },
    })

    const prepared = await signField({
      ctx: { database, actor: le, transport },
      input: { recordId: submitted.id, fieldKey: "preparedSignature" },
    })

    expect(await listNotifications(database, pm)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("ama.owusu@imhogen.test"))
    ).toBe(true)

    await expect(
      signField({
        ctx: { database, actor: he, transport },
        input: { recordId: prepared.id, fieldKey: "approvedSignature" },
      })
    ).rejects.toThrow()

    const reviewed = await signField({
      ctx: { database, actor: pm, transport },
      input: { recordId: prepared.id, fieldKey: "reviewedSignature" },
    })

    expect(reviewed.state).toBe("submitted")
    expect(await listNotifications(database, he)).not.toEqual([])

    const approved = await signField({
      ctx: { database, actor: he, transport },
      input: { recordId: reviewed.id, fieldKey: "approvedSignature" },
    })

    expect(approved.state).toBe("locked")
  })

  it("lets the PM or the HE send it back instead", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft()).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: pm, transport },
      input: { recordId: submitted.id, reason: "Say who maintains it" },
    })

    expect(back.state).toBe("draft")

    const again = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft(ready(), back)).id },
    })

    expect(
      (
        await sendBackRecord({
          ctx: { database, actor: he, transport },
          input: { recordId: again.id, reason: "Name the regulator" },
        })
      ).state
    ).toBe("draft")
  })
})
