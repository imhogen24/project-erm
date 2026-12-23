import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { inspectionStart } from "@/server/delivery/post-transit-inspection"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { toolStatus } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let io: string

let qa: string

let pm: string

let engineer: string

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
  }

  return rows[0]!.id
}

async function lock(tool: string, payload: JsonObject = {}) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', $3, now())",
    [projectId, tool, JSON.stringify(payload)]
  )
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

const today = new Date().toISOString().slice(0, 10)

const point = (name: string, status = "Intact", more: JsonObject = {}) => ({
  point: name,
  status,
  ...more,
})

const intact = () => [
  point("Structural Frame & Welds"),
  point("Paint & Cosmetic Coating"),
  point("Sensitive Electronics / Sensors"),
  point("Cables and Routing"),
]

async function saveD112(values: JsonObject) {
  const { rows: found } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D11.2'",
    [projectId]
  )

  const existing =
    found[0] &&
    (await getRecord({
      ctx: { database, actor: io },
      input: { recordId: found[0].id },
    }))

  return saveDraft({
    ctx: { database, actor: io },
    input: {
      projectId,
      toolId: "D11.2",
      cycle: 1,
      values: {
        fieldEngineer: "Yaw Darko",
        arrivalDate: "2027-01-12",
        arrivalTime: "14:00",
        damage: intact(),
        allComponents: "Yes",
        clearedToMove: "Yes",
        ...values,
      },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })
}

const told = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (notice) => notice.text
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
  )

  projectId = rows[0]!.id
  io = await addPerson("Kofi Ofori", ["IO"])
  qa = await addPerson("Mavis Owusu", ["QA"])
  pm = await addPerson("Abena Boateng", ["PM"])
  engineer = await addPerson("Yaw Darko", ["LFE"])

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, submission, received_at, project_id) SELECT request_id, service_track, $2, now(), id FROM projects WHERE id = $1",
    [projectId, JSON.stringify({ organization_name: "Accra Meats Ltd" })]
  )

  // D11.1 locked: the machine left on 10 Jan 2027 at 09:00.
  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8"]) {
    await lock(tool)
  }

  await lock("D11.1", { dispatchDate: "2027-01-10", dispatchTime: "09:00" })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D11.2 Post-Transit Inspection Log", () => {
  it("opens after D11.1 locks, starting on the project's Field Engineer and the four points", async () => {
    expect(await toolStatus(database, projectId, "D11.2")).toMatchObject({
      missing: [],
    })
    expect(await inspectionStart(database, projectId)).toEqual({
      fieldEngineer: "Yaw Darko",
      damage: intact().map(({ point }) => ({ point })),
    })
    expect(
      await systemValuesOf(database, projectId, "D11.2", {
        id: "",
        state: "notStarted",
        payload: {},
      })
    ).toEqual({ projectClient: "Meat Slicer / Accra Meats Ltd" })
  })

  it("tells the PM and the QA once of a damaged point, and holds submit until it is Intact again", async () => {
    const damaged = (more: JsonObject) => [
      point("Structural Frame & Welds"),
      point("Paint & Cosmetic Coating", "Damaged", more),
      point("Sensitive Electronics / Sensors"),
      point("Cables and Routing"),
    ]

    // Damaged with nothing said yet: saved, and nobody told.
    await saveD112({ damage: damaged({}) })
    expect(await told(pm)).toEqual([])

    const repair = {
      description: "Scratch on the left panel from a strap",
      action: "Touch-up paint on site",
    }

    await saveD112({ damage: damaged(repair) })

    const notice =
      "Post-Transit Inspection Log on Meat Slicer: Paint & Cosmetic Coating arrived damaged: Scratch on the left panel from a strap. Action required: Touch-up paint on site"

    expect(await told(pm)).toEqual([notice])
    expect(await told(qa)).toEqual([notice])

    // Saved again unchanged: no second notice.
    const held = await saveD112({ damage: damaged(repair) })

    expect(await told(pm)).toHaveLength(1)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: io },
          input: { recordId: held.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "damage",
        message: expect.stringContaining("Every point must be Intact"),
      }),
    ])

    // Fixed: set back to Intact, its description kept.
    const fixed = await saveD112({
      damage: [
        point("Structural Frame & Welds"),
        point("Paint & Cosmetic Coating", "Intact", repair),
        point("Sensitive Electronics / Sensors"),
        point("Cables and Routing"),
      ],
    })

    const submitted = await submitRecord({
      ctx: { database, actor: io },
      input: { recordId: fixed.id },
    })

    expect(submitted.state).toBe("submitted")
    expect(submitted.payload.damage).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: "Intact", ...repair }),
      ])
    )
  })

  it("needs the description and action of a damaged point, and an arrival after the dispatch", async () => {
    const saved = await saveD112({
      damage: [
        point("Structural Frame & Welds", "Damaged"),
        ...intact().slice(1),
      ],
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: io },
          input: { recordId: saved.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "damage",
          row: 0,
          column: "description",
          message: "Say what is damaged",
        }),
        expect.objectContaining({
          field: "damage",
          row: 0,
          column: "action",
          message: "Say what will be done",
        }),
      ])
    )

    const early = await saveD112({ arrivalDate: "2027-01-09" })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: io },
          input: { recordId: early.id },
        })
      )
    ).toEqual([
      {
        field: "arrivalDate",
        message: "Must be on or after the dispatch date, 10 Jan 2027",
      },
    ])

    const sameDay = await saveD112({
      arrivalDate: "2027-01-10",
      arrivalTime: "08:30",
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: io },
          input: { recordId: sameDay.id },
        })
      )
    ).toEqual([
      {
        field: "arrivalTime",
        message: "Must be after the dispatch time, 09:00",
      },
    ])
  })

  it("is approved and locked by the QA's signature, which tells the Field Engineer site acceptance is open", async () => {
    const submitted = await submitRecord({
      ctx: { database, actor: io },
      input: { recordId: (await saveD112({})).id },
    })

    expect(await told(qa)).toHaveLength(1)

    const locked = await signField({
      ctx: { database, actor: qa },
      input: { recordId: submitted.id, fieldKey: "qaSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D11.2", locked)
    ).toMatchObject({ signedDate: today })
    expect(await told(engineer)).toContain(
      "Post-Transit Inspection Log on Meat Slicer: The machine arrived on 12 Jan 2027 and is cleared for installation. Site acceptance (D11.3) is open."
    )
  })
})
