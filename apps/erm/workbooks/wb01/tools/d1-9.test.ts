import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role, ServiceTrack } from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import {
  decideChange,
  requestChange,
} from "@imhogen/engine/change-requests/change-requests"
import { sectionsOf } from "@imhogen/engine/pdf/record-document"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { ValidationError } from "@imhogen/engine/records/validate"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { reviewDirectives } from "@/lib/internal-review"
import { reviewValues } from "@/server/review/internal-review"
import { tools } from "@imhogen/engine/tools/registry"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"

import { d13 } from "./d1-3"
import { d18 } from "./d1-8"
import { d19 } from "./d1-9"
import { t3d13a } from "./t3-d1-3a"
import { t3d18a } from "./t3-d1-8a"

const database = createTestDatabase()

for (const tool of [d13, d18, d19, t3d13a, t3d18a]) {
  tools.registerTool(tool)
}

loadUnorderedWorkflow({
  wb01: ["D1.3", "D1.8", "T3.D1.3a", "T3.D1.8a", "D1.9"],
})

let projectId: string

let om: string

let he: string

let pm: string

const complete = {
  primaryObjective: "Check the request is realistic.",
  priority: "High",
  reviews: reviewDirectives.map((each) => ({ ...each, status: "Passed" })),
}

async function addProject(track: ServiceTrack = "Tier_1") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Tema Foods Boiler Skid', $1, $2) RETURNING id",
    [`T-${crypto.randomUUID()}`, track]
  )

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, project_id, submission) SELECT request_id, service_track, id, $2 FROM projects WHERE id = $1",
    [
      rows[0]!.id,
      {
        organization_name: "Tema Foods Ltd",
        project_title: "Packaged boiler skid",
        target_timeline: "12 weeks",
      },
    ]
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
  }

  return rows[0]!.id
}

async function addRecord(toolId: string, state: string, payload: JsonObject) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, state, payload, submitted_at) VALUES ($1, $2, $3, $4, '2026-11-09T10:00:00Z') RETURNING id",
    [projectId, toolId, state, payload]
  )

  return rows[0]!.id
}

beforeEach(async () => {
  await resetTestData(database)

  projectId = await addProject()
  om = await addPerson("Kwabena Asante", ["OM"])
  he = await addPerson("Kwesi Appiah", ["HE"])
  pm = await addPerson("Ama Owusu", ["PM"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("what the system fills in", () => {
  it("names the PM, the client, the synthesis date, the timeline and the project", async () => {
    await addRecord("D1.8", "locked", {})

    expect(await reviewValues(database, projectId)).toMatchObject({
      requestedBy: "Ama Owusu",
      clientName: "Tema Foods Ltd",
      synthesisDate: "9 Nov 2026",
      requiredCompletion: "12 weeks",
      projectTitle: "Packaged boiler skid",
    })
  })

  it("lists D1.3, D1.8 and the client's uploads on Tier 1, with their state", async () => {
    await addRecord("D1.3", "locked", {})

    const values = await reviewValues(database, projectId)

    expect(values.referenceMaterial).toEqual([
      {
        document: "D1.3 Received Request Record",
        link: `/projects/${projectId}/tools/D1.3`,
        status: "Locked",
      },
      {
        document: "D1.8 Needs Assessment Notes",
        link: `/projects/${projectId}/tools/D1.8`,
        status: "Not started",
      },
      {
        document: "Client Supplementary Uploads (D1.1)",
        link: `/projects/${projectId}/tools/D1.1`,
        status: "Not started",
      },
    ])
  })

  it("lists the Tier 3 intake and measurements on a Tier 3 project", async () => {
    projectId = await addProject("Tier_3")

    const values = await reviewValues(database, projectId)

    expect(JSON.stringify(values.referenceMaterial)).toContain("T3.D1.3a")
    expect(JSON.stringify(values.referenceMaterial)).toContain("T3.D1.8a")
  })
})

describe("submitting and approving D1.9", () => {
  it("the OM submits and the HE's approval locks it", async () => {
    const id = await addRecord("D1.9", "draft", complete)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: id },
    })

    expect(
      (
        await approveRecord({
          ctx: { database, actor: he },
          input: { recordId: id },
        })
      ).state
    ).toBe("locked")
  })

  it("needs the objective, the priority and every review's reviewer, focus and status", async () => {
    const id = await addRecord("D1.9", "draft", {
      reviews: complete.reviews.map(({ category }) => ({ category })),
    })

    await expect(
      submitRecord({ ctx: { database, actor: om }, input: { recordId: id } })
    ).rejects.toThrow(ValidationError)
  })

  it("only the HE approves it", async () => {
    const id = await addRecord("D1.9", "draft", complete)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: id },
    })

    await expect(
      approveRecord({ ctx: { database, actor: pm }, input: { recordId: id } })
    ).rejects.toThrow(PermissionDeniedError)
  })
})

describe("rows the OM adds to the reviews", () => {
  const added = {
    category: "Site Access & Safety",
    reviewer: "Kojo Antwi",
    focus: "Can the crane reach the mill floor?",
    status: "Required",
  }

  const withRows = (...rows: JsonObject[]) => ({
    ...complete,
    reviews: [...complete.reviews, ...rows],
  })

  const save = async (values: JsonObject) => {
    const { rows } = await database.pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM tool_records WHERE project_id = $1 AND tool_id = 'D1.9'",
      [projectId]
    )

    return saveDraft({
      ctx: { database, actor: om },
      input: {
        projectId,
        toolId: "D1.9",
        cycle: 1,
        values,
        expectedUpdatedAt: rows[0]?.updated_at,
      },
    })
  }

  it("saves a draft with an added row half filled in", async () => {
    await addRecord("D1.9", "draft", complete)

    const half = { category: added.category }

    expect((await save(withRows(half))).payload).toMatchObject(withRows(half))
  })

  it.each(["category", "reviewer", "focus", "status"])(
    "refuses to submit an added row without its %s, and marks that cell",
    async (column) => {
      const rest = Object.fromEntries(
        Object.entries(added).filter(([key]) => key !== column)
      )

      const id = await addRecord("D1.9", "draft", withRows(rest))

      await expect(
        submitRecord({ ctx: { database, actor: om }, input: { recordId: id } })
      ).rejects.toMatchObject({
        errors: [{ field: "reviews", row: 4, column, message: "Required" }],
      })
    }
  )

  it("refuses a fixed row that is renamed, moved or removed", async () => {
    await addRecord("D1.9", "draft", complete)

    const [first, second, ...others] = complete.reviews

    for (const reviews of [
      [{ ...first!, category: "Other" }, second!, ...others, added],
      [second!, first!, ...others, added],
      [second!, ...others, added],
    ]) {
      await expect(save({ ...complete, reviews })).rejects.toThrow(
        ValidationError
      )
    }
  })

  it("prints them below the fixed ones", () => {
    const table = sectionsOf(d19, withRows(added)).find(
      (section) => "rows" in section && section.rows.length === 5
    )

    expect(table).toMatchObject({
      rows: [
        ...reviewDirectives.map((each) =>
          expect.arrayContaining([each.category])
        ),
        Object.values(added),
      ],
    })
  })

  it("keeps them after an approved change, when another can be added", async () => {
    const id = await addRecord("D1.9", "locked", withRows(added))

    const request = await requestChange({
      ctx: { database, actor: om },
      input: { recordId: id, reason: "One more review" },
    })

    await decideChange({
      ctx: { database, actor: pm },
      input: { requestId: request.id, decision: { outcome: "approved" } },
    })

    const another = { ...added, category: "Power supply" }
    const saved = await save(withRows(added, another))

    expect(saved.id).toBe(id)
    expect(saved.payload.reviews).toEqual(withRows(added, another).reviews)
  })
})
