import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import {
  allowedScoreText,
  bandOf,
  believeOf,
  groupTotal,
  scoreGridOf,
} from "@imhogen/engine/fields/score-grid"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { withKeptRowCounts } from "@/server/records/kept-rows"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { scoreGridStart } from "@/server/records/score-grid-sources"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb05 } from "@/server/workflow/wb05"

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
import { controlPoints, criteria, p43 } from "./p4-3"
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

for (const tool of [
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
  wb05: ["P1.1", "P1.2", "P1.3", "P1.4", "P1.5", "P1.6", "P2.1", "P2.2"],
}

registerTestTools(before)

loadUnorderedWorkflow({
  wb01: before.wb01,
  wb02: before.wb02,
  wb03: before.wb03,
  wb04: before.wb04,
})

const field = p43.fields.find((each) => each.key === "evaluation")!

if (field.type !== "scoreGrid") {
  throw new Error("P4.3's evaluation is a score grid")
}

let projectId: string

let ae: string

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

const CONCEPTS = 3

function lockedConcepts(count = CONCEPTS): JsonObject {
  return {
    synthesis: {
      rows: [{ name: "Position Meat" }],
      concepts: Array.from({ length: count }, () => ({
        cells: [{ pick: "1A Tray" }],
      })),
      remarks: [""],
    },
  }
}

async function unblocked(withP42b = true) {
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
    ...before.wb05,
    "P3a.1",
    "P3a.2",
    "P3a.3",
    "P3b.1",
    "P3b.2",
    "P3b.3",
    "P4.1a",
    "P4.1b",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })
  await addRecord("P4.2a", lockedConcepts())

  if (withP42b) {
    await addRecord("P4.2b", lockedConcepts())
  }
}

type Group = {
  source?: boolean
  scores?: number
  decision?: string
  remarks?: string
}

// A group of the grid, each criterion scored K and C alike, or not scored.
function group({ source = true, scores, decision, remarks }: Group) {
  return {
    ...(source && { source: true }),
    scores: criteria.map((): JsonObject =>
      scores === undefined ? {} : { knowledge: scores, confidence: scores }
    ),
    ...(decision !== undefined && { decision }),
    ...(remarks !== undefined && { remarks }),
  }
}

function filled(...decisions: string[]) {
  return {
    groups: decisions.map((decision, index) =>
      group({
        source: index < CONCEPTS,
        scores: 0.8,
        decision,
        remarks: `Reasoning for synthesis ${index + 1}`,
      })
    ),
  }
}

function checkpoints(responsible?: string): JsonObject[] {
  return controlPoints.map(([controlPoint, requirement]) => ({
    controlPoint: controlPoint!,
    requirement: requirement!,
    ...(responsible !== undefined && { responsible }),
  }))
}

const chosen = ["Selected", "Not Selected", "Not Selected"]

async function draft(values: JsonObject) {
  return saveDraft({
    ctx: { database, actor: ae },
    input: {
      projectId,
      toolId: "P4.3",
      cycle: 1,
      values,
    },
  })
}

async function complete(evaluation: JsonObject = filled(...chosen)) {
  return draft({ evaluation, controlCheckpoints: checkpoints("Kojo Antwi") })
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
  ae = await addPerson("Kojo Antwi", ["AE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("the Believe values", () => {
  it("works out Believe as K × C + (1 − K) × (1 − C), empty until both are typed", () => {
    expect(believeOf(0.8, 0.8)).toBeCloseTo(0.68)
    expect(believeOf(0.8, null)).toBeUndefined()
    expect(believeOf(undefined, 0.5)).toBeUndefined()
  })

  it("averages a synthesis's Believe values in full precision", () => {
    const value = scoreGridOf({
      groups: [
        {
          scores: [
            { knowledge: 0.75, confidence: 0.8 },
            { knowledge: 0.8, confidence: 0.85 },
          ],
        },
      ],
    })

    // 0.65 and 0.71, averaged before any rounding.
    expect(groupTotal(field, value.groups[0]!)).toBeCloseTo(0.68)
  })

  it("names what a total means", () => {
    expect(bandOf(field, 0.85)).toBe("Highly reliable concept")
    expect(bandOf(field, 0.68)).toBe("Promising but needs validation")
    expect(bandOf(field, 0.5)).toBe("High uncertainty")
    expect(bandOf(field, 0.2)).toBe("Not viable")
    expect(bandOf(field, undefined)).toBe("")
  })

  it("takes only numbers from 0 to 1 with two places as they are typed", () => {
    const bounds = field.scores[0]!

    for (const text of ["", "0", "0.", ".", "0.8", "0.85", "1", "1.0"]) {
      expect(allowedScoreText(text, bounds)).toBe(true)
    }

    for (const text of ["1.2", "abc", "0.855", "-0.1", "2"]) {
      expect(allowedScoreText(text, bounds)).toBe(false)
    }
  })
})

describe("P4.3 Believe evaluation matrix", () => {
  it("opens on Tier 1, outside any folder, once P4.2b locks, and never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "P4.3"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("P4.2b", lockedConcepts())

    expect(await open()).toHaveLength(1)
    expect(wb05.tools.find((each) => each.tool === "P4.3")?.folder).toBe(
      undefined
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the AE write it, the HE approve it, the LE and CR read it, and no one else", async () => {
    expect(await can(database, ae, projectId, "P4.3", "write")).toBe(true)
    expect(await can(database, he, projectId, "P4.3", "approve")).toBe(true)

    for (const [name, role] of [
      ["Kwame Boateng", "LE"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])
      expect(await can(database, reader, projectId, "P4.3", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P4.3", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Ama Owusu", "PM"],
      ["Ama Adjei", "LD"],
    ] as const) {
      const outsider = await addPerson(name, [role])
      expect(await can(database, outsider, projectId, "P4.3", "read")).toBe(
        false
      )
    }
  })

  it("starts on one synthesis per P4.2a concept, empty, across the ten criteria", async () => {
    const start = await scoreGridStart(database, projectId, "P4.3")
    const value = scoreGridOf(start.evaluation)

    expect(value.groups).toHaveLength(CONCEPTS)
    expect(value.groups.every((each) => each.source)).toBe(true)
    expect(value.groups[0]!.scores).toHaveLength(10)

    const shown = await withKeptRowCounts(database, projectId, p43)
    const grid = shown.fields.find((each) => each.key === "evaluation")

    expect(grid?.type === "scoreGrid" && grid.groupsFrom.count).toBe(CONCEPTS)
  })

  it("saves the typed scores, and refuses a score outside 0 to 1", async () => {
    const saved = await draft({ evaluation: filled("Selected") })
    const value = scoreGridOf(saved.payload.evaluation)

    expect(value.groups[0]!.scores[0]).toEqual({
      knowledge: 0.8,
      confidence: 0.8,
    })

    const errors = await refusal(
      draft({
        evaluation: {
          groups: [
            { source: true, scores: [{ knowledge: 1.2, confidence: 0.8 }] },
          ],
        },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "evaluation",
        message: "Knowledge must be a number from 0 to 1",
      }),
    ])

    const places = await refusal(
      draft({
        evaluation: {
          groups: [
            { source: true, scores: [{ knowledge: 0.855, confidence: 0.8 }] },
          ],
        },
      })
    )

    expect(places).toEqual([
      expect.objectContaining({
        field: "evaluation",
        message: "Knowledge takes at most 2 decimal places",
      }),
    ])
  })

  it("refuses to submit with a score, decision, remarks or Responsible missing", async () => {
    const evaluation = {
      groups: [
        group({ scores: 0.8, decision: "Selected", remarks: "Best" }),
        { ...group({ scores: 0.8, decision: "Not Selected" }), remarks: " " },
        {
          ...group({ decision: "Not Selected", remarks: "Weak" }),
          scores: criteria.map((_, row): JsonObject =>
            row === 2 ? { knowledge: 0.8 } : { knowledge: 0.8, confidence: 0.8 }
          ),
        },
      ],
    }

    const record = await draft({
      evaluation,
      controlCheckpoints: checkpoints(),
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae, transport },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "evaluation",
          message: "Synthesis 2 · Concept B: write the Remarks",
        }),
        expect.objectContaining({
          field: "evaluation",
          message:
            "Synthesis 3 · Concept C: score Knowledge and Confidence for criteria 3",
        }),
        expect.objectContaining({
          field: "controlCheckpoints",
          column: "responsible",
        }),
      ])
    )
  })

  it("refuses to submit unless exactly one synthesis is Selected", async () => {
    for (const decisions of [
      ["Selected", "Selected", "Not Selected"],
      ["Not Selected", "Not Selected", "Not Selected"],
    ]) {
      await resetTestData(database)
      await restoreSystemPerson(database)
      projectId = await addProject()
      ae = await addPerson("Kojo Antwi", ["AE"])
      await unblocked()

      const record = await complete(filled(...decisions))

      const errors = await refusal(
        submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: record.id },
        })
      )

      expect(errors).toEqual([
        expect.objectContaining({
          field: "evaluation",
          message: "Mark exactly one synthesis Selected",
        }),
      ])
    }
  })

  it("lets the AE add a synthesis, Selected or not, but keeps P4.2a's", async () => {
    const added = await complete(
      filled("Not Selected", "Not Selected", "Not Selected", "Selected")
    )

    expect(
      (
        await submitRecord({
          ctx: { database, actor: ae, transport },
          input: { recordId: added.id },
        })
      ).state
    ).toBe("submitted")

    await resetTestData(database)
    await restoreSystemPerson(database)
    projectId = await addProject()
    ae = await addPerson("Kojo Antwi", ["AE"])
    await unblocked()

    const removed = await complete(filled("Selected", "Not Selected"))

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae, transport },
        input: { recordId: removed.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "evaluation",
        message: "Must keep the 3 syntheses from P4.2a",
      }),
    ])
  })

  it("tells the HE on submit, who approves it to lock", async () => {
    const record = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: (await complete()).id },
    })

    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)

    const locked = await approveRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: record.id },
    })

    expect(locked.state).toBe("locked")
  })

  it("lets the HE send it back to the AE", async () => {
    const record = await submitRecord({
      ctx: { database, actor: ae, transport },
      input: { recordId: (await complete()).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: {
        recordId: record.id,
        reason: "Justify the confidence scores of Synthesis 2",
      },
    })

    expect(back.state).toBe("draft")
  })

  it("puts the matrix, totals, decision summary and checkpoints in the PDF, with no formula", () => {
    const sections = sectionsOf(p43, {
      evaluation: filled(...chosen),
      controlCheckpoints: checkpoints("Kojo Antwi"),
    })

    expect(sections.map((each) => each.title)).toEqual([
      "EVALUATION CRITERIA: Synthesis 1 · Concept A",
      "EVALUATION CRITERIA: Synthesis 2 · Concept B",
      "EVALUATION CRITERIA: Synthesis 3 · Concept C",
      "DECISION SUMMARY",
      "CONTROL CHECKPOINTS",
    ])

    const [first] = sections

    expect(first).toMatchObject({
      kind: "table",
      columns: ["Criterion", "Knowledge", "Confidence", "Believe"],
      total: ["Total Believe Score", "", "", "0.68"],
    })

    expect(first?.kind === "table" && first.rows[0]).toEqual([
      `1. ${criteria[0]}`,
      "0.80",
      "0.80",
      "0.68",
    ])

    expect(sections[3]).toMatchObject({
      kind: "table",
      rows: [
        [
          "Synthesis 1 · Concept A",
          "0.68",
          "Promising but needs validation",
          "Selected",
          "Reasoning for synthesis 1",
        ],
        expect.any(Array),
        expect.any(Array),
      ],
    })

    expect(JSON.stringify(sections)).not.toMatch(/formula|K \*|\(1 - K\)/i)
  })
})
