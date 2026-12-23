import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
import {
  cellFollowerOf,
  followRows,
  rowFollowersOf,
} from "@imhogen/engine/fields/follow-dates"
import { rowPickOptions, withoutRow } from "@imhogen/engine/fields/row-options"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { can } from "@imhogen/engine/permissions"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"
import { availableTools } from "@imhogen/engine/workflow/workflow"

import { p16 } from "./p1-6"
import { p21 } from "./p2-1"
import {
  p22,
  controlPoints,
  designPhases,
  meetingTypes,
  metrics,
  milestones,
  resourceTypes,
} from "./p2-2"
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

// P3a.1 and P3a.2, which Workbook 5's map names after P2.2 and
// P3a.1.
for (const tool of [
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
  wb05: ["P1.1", "P1.2", "P1.3", "P1.4", "P1.5"],
}

registerTestTools(before)

// Workbook 5 keeps its real order, so P2.2 waits for P2.1.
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

// Everything before P2.2, with P2.1 locked unless `withPlanning` is false.
async function unblocked(withPlanning = true) {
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
    "P1.6",
  ]) {
    await addRecord(toolId)
  }

  await addRecord("D3.10", { authorized: "Yes" })

  if (withPlanning) {
    await addRecord("P2.1")
  }
}

async function openPlan() {
  return (await availableTools(database, projectId)).filter(
    (each) => each.toolId === "P2.2"
  )
}

function table(key: string) {
  const field = p22.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${key} is not a table`)
  }

  return field
}

const owner = "Kwame Boateng"

// A table's rows, each a row of JSON cells.
function rows(list: JsonObject[]) {
  return list
}

// The cells of one column of a table the sheet works out.
function shownColumn(shown: JsonObject, key: string, column: string) {
  return z
    .array(z.record(z.string(), z.json()))
    .parse(shown[key])
    .map((row) => row[column])
}

// The plan as the LE submits it: every phase dated and owned, two tasks,
// and someone responsible for every checkpoint.
function ready() {
  return {
    projectObjective: "Build a bench-top meat slicer",
    scopeDefinition: "Design to validated prototype",
    keyDeliverables: "CAD, drawings, prototype",
    successCriteria: "Slices 2–20 mm evenly",
    phasePlan: rows(
      designPhases.map((phase, index) => ({
        phase,
        startDate: `2027-0${index + 1}-01`,
        endDate: `2027-0${index + 1}-20`,
        owner,
        status: "Not Started",
      }))
    ),
    tasks: rows([
      {
        taskName: "Write the brief",
        linkedTool: "CATK1",
        startDate: "2027-01-01",
        endDate: "2027-01-10",
        owner,
        dependency: "None",
      },
      {
        taskName: "Sketch concepts",
        linkedTool: "CATK2",
        startDate: "2027-02-01",
        endDate: "2027-02-20",
        owner,
        dependency: "Task 1",
      },
    ]),
    milestones: rows(
      milestones.map(([milestone, linkedGate]) => ({
        milestone,
        linkedGate,
      }))
    ),
    resources: rows(resourceTypes.map((resourceType) => ({ resourceType }))),
    performance: rows(metrics.map((metric) => ({ metric }))),
    communication: rows(meetingTypes.map((meetingType) => ({ meetingType }))),
    controlCheckpoints: rows(
      controlPoints.map(([controlPoint, requirement]) => ({
        controlPoint,
        requirement,
        responsible: owner,
      }))
    ),
  }
}

async function draft(values: JsonObject = ready()) {
  return saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "P2.2",
      cycle: 1,
      values,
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
  le = await addPerson(owner, ["LE"])
  he = await addPerson("Yaw Asante", ["HE"])
  await unblocked()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P2.2 design execution plan", () => {
  it("opens on Tier 1 once P2.1 locks, and never on Tier 3", async () => {
    projectId = await addProject()
    await unblocked(false)

    expect(await openPlan()).toEqual([])

    await addRecord("P2.1")

    expect(await openPlan()).toHaveLength(1)

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await openPlan()).toEqual([])
  })

  it("lets the LE write it, the HE approve it, the PM and CR read it, and no one else", async () => {
    expect(await can(database, le, projectId, "P2.2", "write")).toBe(true)
    expect(await can(database, he, projectId, "P2.2", "approve")).toBe(true)

    for (const [name, role] of [
      ["Ama Owusu", "PM"],
      ["Abena Darko", "CR"],
    ] as const) {
      const reader = await addPerson(name, [role])

      expect(await can(database, reader, projectId, "P2.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "P2.2", "write")).toBe(
        false
      )
    }

    for (const [name, role] of [
      ["Akosua Client", "Client"],
      ["Kojo Antwi", "AE"],
      ["Esi Quaye", "QA"],
      ["Kofi Mensah", "FO"],
    ] as const) {
      const outsider = await addPerson(name, [role])

      expect(await can(database, outsider, projectId, "P2.2", "read")).toBe(
        false
      )
    }
  })

  it("starts each table as the sheet does", () => {
    expect(table("phasePlan").prefilledRows).toEqual(designPhases)
    expect(table("tasks").startsWithRow).toBe(5)
    expect(serialOf(table("tasks").columns[0]!.numbered, 4)).toBe("5")
    expect(table("milestones").fixedRows).toEqual(
      milestones.map(([milestone, linkedGate]) => ({ milestone, linkedGate }))
    )
    expect(table("resources").fixedRows).toHaveLength(4)
    expect(table("risks").startsWithRow).toBe(true)
    expect(table("performance").fixedRows).toHaveLength(4)
    expect(table("communication").fixedRows).toHaveLength(3)
    expect(table("changes").fixedRows).toBeUndefined()
    expect(table("changes").startsWithRow).toBeUndefined()
    expect(table("controlCheckpoints").onlyFixedRows).toBe(true)
  })

  it("works out each phase's duration and each metric's variance", () => {
    const shown = computedCells(p22.fields, {
      phasePlan: [
        { startDate: "2027-01-01", endDate: "2027-01-10" },
        { startDate: "2027-01-10", endDate: "2027-01-01" },
        { startDate: "2027-01-01" },
      ],
      performance: [
        { target: "100%", actual: "10 %" },
        { target: "30", actual: "32.5" },
        { target: "High", actual: "4" },
        { target: "5" },
      ],
    })

    expect(shownColumn(shown, "phasePlan", "durationDays")).toEqual([
      "9",
      "",
      "",
    ])
    expect(shownColumn(shown, "performance", "variance")).toEqual([
      "90 %",
      "-2.5",
      "",
      "",
    ])
  })

  it("starts a task's dates on its linked phase, and a milestone's due date on its gate's phase end, until picked by hand", () => {
    const { phasePlan } = ready()
    const values: JsonObject = { phasePlan }
    const followers = rowFollowersOf(p22.fields)

    const follow = (key: string, rows: JsonObject[], applied = []) =>
      followRows(
        rows,
        followers
          .filter((each) => each.table === key)
          .map((each) =>
            cellFollowerOf(
              each,
              () => "",
              (field) => values[field]
            )
          ),
        applied
      )

    const tasks = follow("tasks", [
      { linkedTool: "CATK2" },
      { linkedTool: "CATK3", startDate: "2027-03-05", endDate: "" },
      {},
    ])

    expect(tasks.rows).toEqual([
      { linkedTool: "CATK2", startDate: "2027-02-01", endDate: "2027-02-20" },
      { linkedTool: "CATK3", startDate: "2027-03-05", endDate: "2027-03-20" },
      {},
    ])

    // Moving to another phase follows it, but a date typed by hand stays.
    const moved = followRows(
      [
        { ...tasks.rows[0]!, linkedTool: "CATK4" },
        { ...tasks.rows[1]!, linkedTool: "CATK1" },
      ],
      followers
        .filter((each) => each.table === "tasks")
        .map((each) =>
          cellFollowerOf(
            each,
            () => "",
            (field) => values[field]
          )
        ),
      tasks.applied
    )

    expect(moved.rows).toEqual([
      { linkedTool: "CATK4", startDate: "2027-04-01", endDate: "2027-04-20" },
      { linkedTool: "CATK1", startDate: "2027-03-05", endDate: "2027-01-20" },
    ])

    const due = follow(
      "milestones",
      milestones.map(([milestone, linkedGate]) => ({ milestone, linkedGate }))
    )

    expect(due.rows.map((row) => row.dueDate)).toEqual([
      "2027-01-20",
      "2027-01-20",
      "2027-02-20",
      "2027-03-20",
      "2027-04-20",
      "2027-05-20",
    ])
  })

  it("lists None and the other tasks as a task's dependency", () => {
    const dependency = table("tasks").columns.find(
      (column) => column.key === "dependency"
    )!

    expect(rowPickOptions(dependency, 1, 3)).toEqual([
      "None",
      "Task 1",
      "Task 3",
    ])
  })

  it("keeps each dependency on the same task when a task is removed", () => {
    const tasks = [
      { taskName: "A", dependency: "Task 3" },
      { taskName: "B", dependency: "None" },
      { taskName: "C", dependency: "Task 2" },
      { taskName: "D", dependency: "Task 1" },
    ]

    expect(withoutRow(table("tasks").columns, tasks, 1)).toEqual([
      { taskName: "A", dependency: "Task 2" },
      { taskName: "C", dependency: "" },
      { taskName: "D", dependency: "Task 1" },
    ])
  })

  it("refuses an empty overview, an unowned or misdated phase, an incomplete task and an unassigned checkpoint", async () => {
    const values = ready()

    values.scopeDefinition = ""
    delete values.phasePlan[1]!.owner
    values.phasePlan[2]!.endDate = "2027-02-01"
    delete values.tasks[0]!.linkedTool
    delete values.controlCheckpoints[4]!.responsible

    const said = await refusal(
      submitRecord({
        ctx: { database, actor: le, transport },
        input: { recordId: (await draft(values)).id },
      })
    )

    expect(
      said.map(({ field, row, column }) => [field, row ?? null, column ?? null])
    ).toEqual(
      expect.arrayContaining([
        ["scopeDefinition", null, null],
        ["phasePlan", 1, "owner"],
        ["phasePlan", 2, "endDate"],
        ["tasks", 0, "linkedTool"],
        ["controlCheckpoints", 4, "responsible"],
      ])
    )
    expect(said).toHaveLength(5)
    expect(said.find((each) => each.column === "endDate")?.message).toBe(
      "Must be on or after the Start Date"
    )
  })

  it("refuses a task depending on itself or on a task that is not there", async () => {
    const values = ready()

    values.tasks[1]!.dependency = "Task 2"

    expect(await refusal(draft(values))).not.toEqual([])

    values.tasks[1]!.dependency = "Task 3"

    expect(await refusal(draft(values))).not.toEqual([])
  })

  it("takes milestones, resources, metrics and meetings the LE adds", async () => {
    const values = ready()

    values.milestones.push({ milestone: "Pilot Run", linkedGate: "G5" })
    values.resources.push({ resourceType: "Lab Time" })
    values.performance.push({ metric: "Cost Variance" })
    values.communication.push({ meetingType: "Client Update" })

    expect(
      (
        await submitRecord({
          ctx: { database, actor: le, transport },
          input: { recordId: (await draft(values)).id },
        })
      ).state
    ).toBe("submitted")
  })

  it("tells the HE on submit, who approves it to lock it", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft()).id },
    })

    expect(await listNotifications(database, he)).not.toEqual([])
    expect(
      transport.sent.some((each) => each.to.includes("yaw.asante@imhogen.test"))
    ).toBe(true)
    expect(
      (
        await approveRecord({
          ctx: { database, actor: he, transport },
          input: { recordId: submitted.id },
        })
      ).state
    ).toBe("locked")
  })

  it("lets the HE send it back instead", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: le, transport },
      input: { recordId: (await draft()).id },
    })

    const back = await sendBackRecord({
      ctx: { database, actor: he, transport },
      input: { recordId: submitted.id, reason: "Give CATK3 more time" },
    })

    expect(back.state).toBe("draft")
  })
})
