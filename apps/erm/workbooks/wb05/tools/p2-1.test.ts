import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { getRecord } from "@imhogen/engine/records/get-record"
import { InvalidTransitionError } from "@imhogen/engine/records/record-errors"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { p13 } from "./p1-3"
import { p14 } from "./p1-4"
import { p15 } from "./p1-5"
import { p16 } from "./p1-6"
import { p21, planSteps, reviewAreas } from "./p2-1"
import { p22 } from "./p2-2"
import { p3a1 } from "./p3a-1"
import { p3a2 } from "./p3a-2"
import { p3a3 } from "./p3a-3"
import { p3b1 } from "./p3b-1"
import { p3b2 } from "./p3b-2"
import { p3b3 } from "./p3b-3"
import { p41a } from "./p4-1a"
import { p41b } from "./p4-1b"
import { p42a } from "./p4-2a"
import { p42b } from "./p4-2b"
import { p43 } from "./p4-3"
import { p44a } from "./p4-4a"
import { p44b } from "./p4-4b"
import { p45a } from "./p4-5a"
import { p45b } from "./p4-5b"
import { p5a1 } from "./p5a-1"
import { p5a2 } from "./p5a-2"
import { p5a3 } from "./p5a-3"
import { p5a4 } from "./p5a-4"
import { p5a5 } from "./p5a-5"
import { p5b1 } from "./p5b-1"
import { p5b2 } from "./p5b-2"
import { p61 } from "./p6-1"
import { p62 } from "./p6-2"

const database = createTestDatabase()

// P1.3 to P3a.2, which Workbook 5's map names up to and after P2.1.
for (const tool of [
  p13,
  p14,
  p15,
  p16,
  p21,
  p22,
  p3a1,
  p3a2,
  p3a3,
  p3b1,
  p3b2,
  p3b3,
  p41a,
  p41b,
  p42a,
  p42b,
  p43,
  p44a,
  p44b,
  p45a,
  p45b,
  p5a1,
  p5a2,
  p5a3,
  p5a4,
  p5a5,
  p5b1,
  p5b2,
  p61,
  p62,
]) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const before = {
  wb01: ["D1.8", "D1.13", "D1.14", "D1.15", "T3.D1.15a", "D1.16"],
  wb02: ["D2.1", "D2.2", "D2.6", "D2.12", "D2.14"],
  wb03: ["D3.10"],
  wb04: ["D4.8"],
  wb05: ["P1.1", "P1.2"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so P2.1 waits for P1.6.
loadUnorderedWorkflow({
  wb01: before.wb01,
  wb02: before.wb02,
  wb03: before.wb03,
  wb04: before.wb04,
})

let projectId: string

let le: string

let he: string

let transport: FakeTransport

async function addProject(track = "Tier_1") {
  const requestId = `${track}-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ($1, $2, $3) RETURNING id",
    ["Meat Slicer", requestId, track]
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

// Everything before P2.1 locked, P1.6 too unless `withSpecifications` is
// false.
async function unblocked(withSpecifications = true) {
  for (const toolId of [
    "D1.14",
    "D1.15",
    "D1.16",
    "D2.1",
    "D2.2",
    "D2.6",
    "D2.12",
    "D2.14",
    "D4.8",
    "P1.1",
    "P1.2",
    "P1.3",
    "P1.4",
    "P1.5",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withSpecifications) {
    await addRecord("P1.6")
  }
}

async function openPlanning() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P2.1"
  )
}

function table(key: string) {
  const field = p21.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

// Every P2 step Complete.
function ready() {
  return {
    planSteps: planSteps.map(
      ([
        processCode,
        processStep,
        description,
        keyOutput,
        responsible,
        approval,
      ]) => ({
        processCode: processCode!,
        processStep: processStep!,
        description: description!,
        keyOutput: keyOutput!,
        responsible: responsible!,
        approval: approval!,
        status: "Complete",
      })
    ),
  }
}

// The HE's review, decided as `overallDecision`.
function review(overallDecision: string, reviewerComments?: string) {
  return {
    reviewSummary: reviewAreas.map((reviewArea) => ({
      reviewArea,
      keyFindings: "Sound",
      decision: overallDecision,
    })),
    overallDecision,
    ...(reviewerComments && { reviewerComments }),
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P2.1",
      cycle: 1,
      values,
    },
  })
}

async function submitted() {
  return submitRecord({
    ctx: { database, actor: le, transport },
    input: { recordId: (await draft()).id },
  })
}

// The HE answers the review on the submitted record.
async function reviewed(values: JsonObject) {
  const record = await getRecord({
    ctx: { database, actor: he },
    input: { recordId: (await submitted()).id },
  })

  return saveDraft({
    ctx: { database, actor: he },
    input: {
      projectId,
      toolId: "P2.1",
      cycle: 1,
      values: { ...ready(), ...values },
      expectedUpdatedAt: record.updatedAt,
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

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  transport = createFakeTransport()
  projectId = await addProject()
  le = await addPerson("Kwame Boateng", ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("P2.1 design work planning and strategy", () => {
  it("opens on Tier 1 once P1.6 locks, and never on Tier 3", async () => {
    await unblocked(false)

    expect(await openPlanning()).toEqual([])

    await addRecord("P1.6")

    expect(await openPlanning()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openPlanning()).toEqual([])
  })

  it("opens P2.2 only once it locks", async () => {
    await unblocked()

    const opened = async () =>
      (await availableTools(database, projectId)).some(
        (each) => each.toolId === "P2.2"
      )

    expect(await opened()).toBe(false)

    await addRecord("P2.1")

    expect(await opened()).toBe(true)
  })

  it("lets the LE write it, the HE approve it, the PM and CR read it, and hides it from the rest", async () => {
    expect(await can(database, le, projectId, "P2.1", "write")).toBe(true)
    expect(await can(database, he, projectId, "P2.1", "approve")).toBe(true)

    for (const [name, role] of [
      ["Ama Owusu", "PM"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P2.1", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P2.1", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
    ] as const) {
      const other = await addPerson(name, [role])

      expect(await can(database, other, projectId, "P2.1", "read")).toBe(false)
    }
  })

  it("holds the P2 steps, the review and the reference documents, in one part", () => {
    expect(p21.parts).toBeUndefined()
    expect(p21.fields.map((field) => field.key)).toEqual([
      "planSteps",
      "reviewSummary",
      "overallDecision",
      "reviewerComments",
      "needsAssessment",
      "draftScope",
      "projectBrief",
    ])
    expect(
      p21.fields.flatMap((each) =>
        each.type === "pdfPreview" ? [each.source] : []
      )
    ).toEqual([{ tool: "D1.8" }, { tool: "D1.13" }, { tool: "D1.15" }])
  })

  it("fixes the eight P2 steps on Pending, with no rows added, and six review areas", () => {
    const steps = table("planSteps")

    expect(steps.onlyFixedRows).toBe(true)
    expect(steps.fixedRows?.map((row) => row.processCode)).toEqual([
      "P2.1",
      "P2.2",
      "P2.3",
      "P2.4",
      "P2.5",
      "P2.6",
      "P2.7",
      "P2.8",
    ])
    expect(
      steps.columns.find((column) => column.key === "status")?.startsAs
    ).toBe("Pending")
    expect(
      table("reviewSummary").fixedRows?.map((row) => row.reviewArea)
    ).toEqual(reviewAreas)
  })
})

describe("submitting", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("refuses while a P2 step is still Pending", async () => {
    const values = ready()

    values.planSteps[5]!.status = "Pending"

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: (await draft(values)).id },
      })
    )

    expect(said.map((each) => each.message)).toEqual([
      "Every P2 step must be Complete",
    ])
  })

  it("refuses a ninth P2 step", async () => {
    const values = ready()

    values.planSteps.push({ ...values.planSteps[0]!, processCode: "P2.9" })

    expect(await refusal(draft(values))).not.toEqual([])
  })

  it("keeps the review out of the LE's hands", async () => {
    const saved = await draft({ ...ready(), ...review("Approved") })

    expect(saved.payload.overallDecision).toBeUndefined()
    expect(saved.payload.reviewSummary).toBeUndefined()
  })

  it("tells the HE on submit", async () => {
    await submitted()

    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)
  })
})

describe("the HE's review", () => {
  beforeEach(async () => {
    await unblocked()
  })

  it("locks on Approved once every review row is answered", async () => {
    const record = await reviewed(review("Approved"))

    expect(record.payload.overallDecision).toBe("Approved")
    expect(record.payload.planSteps).toEqual(ready().planSteps)

    expect(
      (
        await approveRecord({
          ctx: { database, actor: he, transport },
          input: { recordId: record.id },
        })
      ).state
    ).toBe("locked")
  })

  it("refuses to approve with a review row unanswered", async () => {
    const values = review("Approved")

    values.reviewSummary[2]!.keyFindings = ""

    const record = await reviewed(values)

    const said = await refusal(
      approveRecord({
        ctx: { database, actor: he, transport },
        input: { recordId: record.id },
      })
    )

    expect(said.map(({ row, column }) => [row, column])).toEqual([
      [2, "keyFindings"],
    ])
  })

  it("refuses to approve on Revise, and to send back on Approved", async () => {
    const revise = await reviewed(review("Revise", "Recheck the cost estimate"))

    await expect(
      approveRecord({
        ctx: { database, actor: he, transport },
        input: { recordId: revise.id },
      })
    ).rejects.toThrow(InvalidTransitionError)

    const approved = await saveDraft({
      ctx: { database, actor: he },
      input: {
        projectId,
        toolId: "P2.1",
        cycle: 1,
        values: { ...ready(), ...review("Approved") },
        expectedUpdatedAt: revise.updatedAt,
      },
    })

    await expect(
      sendBackRecord({
        ctx: { database, actor: he, transport },
        input: { recordId: approved.id, reason: "" },
      })
    ).rejects.toThrow(InvalidTransitionError)
  })

  it("sends Revise or Reject back with the Reviewer Comments as the reason", async () => {
    const record = await reviewed(
      review("Reject", "The time plan is not realistic")
    )

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id, reason: "" },
    })

    expect(back.state).toBe("draft")
    expect(await sentBackReason(database, back)).toBe(
      "The time plan is not realistic"
    )
  })

  it("needs the Reviewer Comments to send it back", async () => {
    const record = await reviewed(review("Revise"))

    const said = await refusal(
      sendBackRecord({
        ctx: { database, actor: he, transport },
        input: { recordId: record.id, reason: "" },
      })
    )

    expect(said.map((each) => each.field)).toEqual(["reviewerComments"])
  })
})
