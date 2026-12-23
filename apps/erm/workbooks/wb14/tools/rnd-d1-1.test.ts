import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { unmetSubmitRules } from "@imhogen/engine/records/filled-on-lock"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  renderingExecutionStart,
  renderingStages,
} from "@/server/rendering/rendering-execution"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

import { rndD11 } from "./rnd-d1-1"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let ae: string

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

const configuration: JsonObject = renderingExecutionStart()

// A component as the AE keeps it: every stage `stage`, its render ready.
function component(componentName: string, stage = "Done"): JsonObject {
  return {
    componentName,
    assignee: "Assigned Engineer",
    priority: "High",
    ...Object.fromEntries(renderingStages.map(([key]) => [key, stage])),
    renderStatus: "Ready for Render",
  }
}

// A starting row nobody wrote in: its stages still Pending.
const blankRow: JsonObject = Object.fromEntries(
  renderingStages.map(([key]) => [key, "Pending"])
)

function tracked(...rows: JsonObject[]): JsonObject {
  return { ...configuration, components: rows }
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

// The PDF's Est. Compute Load of each row, worked out as the page does.
function loads(values: JsonObject) {
  const table = sectionsOf(rndD11, {
    ...values,
    ...computedCells(rndD11.fields, values),
  }).find((section) => section.kind === "table")

  if (table?.kind !== "table") {
    return []
  }

  const column = table.columns.indexOf("Est. Compute Load")

  return table.rows.map((row) => row[column])
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  projectId = await addProject()
  ae = await addPerson("Assigned Engineer", ["AE"])
  await addRecord("D6.5.2")
})

afterAll(async () => {
  await database.pool.end()
})

describe("RND.D1.1 KeyShot 3D rendering execution engine", () => {
  it("opens on Tier 1 once D6.5.2 locks, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "RND.D1.1"
      )

    expect(await open()).toHaveLength(1)

    projectId = await addProject()

    expect(await open()).toEqual([])

    projectId = await addProject("Tier_3")
    await addRecord("D6.5.2")

    expect(await open()).toEqual([])
  })

  it("lets the AE write and lock it, the PM, LE, LD, HE, CR and IT/Admin read it, and the client not see it", async () => {
    const readers = [
      await addPerson("Project Manager", ["PM"]),
      await addPerson("Lead Engineer", ["LE"]),
      await addPerson("Lead Draftsman", ["LD"]),
      await addPerson("Head of Engineering", ["HE"]),
      await addPerson("CR Checker", ["CR"]),
      await addPerson("System Admin", ["IT/Admin"]),
    ]

    const client = await addPerson("Client Contact", ["Client"])

    expect(await can(database, ae, projectId, "RND.D1.1", "write")).toBe(true)

    for (const reader of readers) {
      expect(await can(database, reader, projectId, "RND.D1.1", "read")).toBe(
        true
      )
      expect(await can(database, reader, projectId, "RND.D1.1", "write")).toBe(
        false
      )
    }

    expect(await can(database, client, projectId, "RND.D1.1", "read")).toBe(
      false
    )
  })

  it("starts on the sheet's 4K GPU render at 256 samples", () => {
    expect(renderingExecutionStart()).toEqual({
      baseWidth: 3840,
      baseHeight: 2160,
      coreEngine: "GPU / CUDA",
      targetSamples: 256,
    })
  })

  it("works out every row's compute load from the resolution and samples", () => {
    const rows = [component("Frame"), blankRow]

    expect(loads(tracked(...rows))).toEqual(["Critical load", "Critical load"])

    expect(loads({ ...tracked(...rows), targetSamples: 128 })).toEqual([
      "High load",
      "High load",
    ])

    // A number still typed as text, an exponent included.
    expect(loads({ ...tracked(...rows), targetSamples: "1.5e2" })).toEqual([
      "High load",
      "High load",
    ])

    expect(loads({ ...tracked(...rows), targetSamples: "64" })).toEqual([
      "Standard load",
      "Standard load",
    ])

    // Exactly at a band's edge is the band below.
    expect(
      loads({
        ...tracked(...rows),
        baseWidth: 1000,
        baseHeight: 1000,
        targetSamples: 1000,
      })
    ).toEqual(["Standard load", "Standard load"])

    // Empty while a field is: the PDF's dash for an empty cell.
    expect(loads({ ...tracked(...rows), baseHeight: null })).toEqual(["—", "—"])
  })

  it("refuses a submit while a stage is not Done, naming the row and passing the blank ones by", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "RND.D1.1",
        cycle: 1,
        values: tracked(
          component("Frame Assembly"),
          blankRow,
          { ...component("Worktable"), studioLighting: "WIP" },
          blankRow
        ),
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "components",
        message: "Studio Lighting must be Done in every row: PID 3",
      }),
    ])
  })

  it("refuses a submit while a render is still In Progress, naming the component", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "RND.D1.1",
        cycle: 1,
        values: tracked(component("Frame Assembly"), {
          ...component("Base Frame"),
          renderStatus: "In Progress",
        }),
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({
        field: "components",
        row: 1,
        message:
          "Base Frame: Render Status must be Ready for Render or Complete",
      }),
    ])
  })

  it("counts a table of only blank rows as having no rows in its submit rules", () => {
    expect(
      unmetSubmitRules("RND.D1.1", tracked(blankRow, blankRow)).map(
        (each) => each.message
      )
    ).toEqual(
      renderingStages.map(([, label]) => `${label} must be Done in every row`)
    )

    expect(
      unmetSubmitRules("RND.D1.1", tracked(component("Frame"), blankRow))
    ).toEqual([])
  })

  it("refuses a submit with only blank rows", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "RND.D1.1",
        cycle: 1,
        values: tracked(blankRow, blankRow),
      },
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: ae },
        input: { recordId: record.id },
      })
    )

    expect(errors).toEqual([
      expect.objectContaining({ field: "components", message: "Required" }),
    ])
  })

  it("locks on the AE's submit, keeping only the rows written in", async () => {
    const record = await saveDraft({
      ctx: { database, actor: ae },
      input: {
        projectId,
        toolId: "RND.D1.1",
        cycle: 1,
        values: tracked(
          component("Frame Assembly"),
          blankRow,
          { ...component("Base Frame"), renderStatus: "Complete" },
          blankRow
        ),
      },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: ae },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("locked")
    expect(submitted.payload.components).toEqual([
      component("Frame Assembly"),
      { ...component("Base Frame"), renderStatus: "Complete" },
    ])
  })
})
