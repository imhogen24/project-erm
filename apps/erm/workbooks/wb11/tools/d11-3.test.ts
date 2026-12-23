import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { acceptanceStart } from "@/server/delivery/site-acceptance"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { getRecord } from "@imhogen/engine/records/get-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { signRow } from "@imhogen/engine/records/sign-row"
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

let engineer: string

let client: string

let pm: string

let lo: string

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

// A picture uploaded to the project by `person`, as the signing pad does.
async function upload(person: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, 'signature.png', 1200, 'image/png', $2, $3) RETURNING id",
    [`key-${Math.random()}`, person, projectId]
  )

  return `file:${rows[0]!.id}`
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

const feature = (name: string) => ({ feature: name, notes: "Shown" })

const operator = (name: string, training = "Completed") => ({
  operatorName: name,
  jobTitle: "Machine Operator",
  training,
  trainingDate: "2027-01-14",
})

const filled: JsonObject = {
  leadEngineer: "Yaw Darko",
  walkthroughDate: "2027-01-14",
  clientRepresentative: "Ama Mensah",
  walkthrough: [
    feature("Safe Power-On & Initialization Sequence"),
    feature("Emergency Stop (E-Stop) & Safety Interlocks"),
  ],
  operators: [operator("Kwame Asante"), operator("Efua Mensah")],
}

async function current() {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D11.3'",
    [projectId]
  )

  return (
    rows[0] &&
    (await getRecord({
      ctx: { database, actor: engineer },
      input: { recordId: rows[0].id },
    }))
  )
}

async function saveD113(values: JsonObject, by = engineer) {
  const existing = await current()

  return saveDraft({
    ctx: { database, actor: by },
    input: {
      projectId,
      toolId: "D11.3",
      cycle: 1,
      values: { ...filled, ...values },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })
}

// Each operator signs their row on the Field Engineer's screen.
async function signOperators(record: ToolRecord) {
  let signed = record

  for (const [row, name] of ["Kwame Asante", "Efua Mensah"].entries()) {
    signed = await signRow({
      ctx: { database, actor: engineer },
      input: {
        recordId: signed.id,
        cell: { field: "operators", row, column: "operatorSignature" },
        updatedAt: signed.updatedAt.toISOString(),
        onSite: { name, drawing: await upload(engineer) },
      },
    })
  }

  return signed
}

// The client's answers, saved on the submitted record.
async function answer(
  record: ToolRecord,
  acknowledged: string[],
  satisfied: string
) {
  return saveDraft({
    ctx: { database, actor: client },
    input: {
      projectId,
      toolId: "D11.3",
      cycle: 1,
      values: {
        acknowledgements: acknowledged.map((each, index) => ({
          sn: `2.${index + 1}`,
          acknowledged: each,
        })),
        satisfied,
      },
      expectedUpdatedAt: record.updatedAt,
    },
  })
}

const told = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (notice) => `${notice.title}: ${notice.text}`
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
  )

  projectId = rows[0]!.id
  engineer = await addPerson("Yaw Darko", ["LFE"])
  client = await addPerson("Ama Mensah", ["Client"])
  pm = await addPerson("Abena Boateng", ["PM"])
  lo = await addPerson("Comfort Nyarko", ["LO"])

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, submission, received_at, project_id) SELECT request_id, service_track, $2, now(), id FROM projects WHERE id = $1",
    [
      projectId,
      JSON.stringify({
        organization_name: "Accra Meats Ltd",
        contact_person: "Ama Mensah",
      }),
    ]
  )

  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8", "D11.1"]) {
    await lock(tool)
  }

  // D11.2 locked: the machine arrived on 12 Jan 2027.
  await lock("D11.2", { arrivalDate: "2027-01-12" })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D11.3 Site Acceptance & Training Record", () => {
  it("opens after D11.2 locks, starting on the Field Engineer, the client's contact and the four features", async () => {
    expect(await toolStatus(database, projectId, "D11.3")).toMatchObject({
      missing: [],
    })
    expect(await acceptanceStart(database, projectId)).toEqual({
      leadEngineer: "Yaw Darko",
      clientRepresentative: "Ama Mensah",
      walkthrough: [
        { feature: "Safe Power-On & Initialization Sequence" },
        { feature: "Loading / Unloading Procedures" },
        { feature: "Emergency Stop (E-Stop) & Safety Interlocks" },
        { feature: "Routine Maintenance & Cleaning Points" },
      ],
    })

    const saved = await saveD113({})

    expect(
      await systemValuesOf(database, projectId, "D11.3", saved)
    ).toMatchObject({
      projectClient: "Meat Slicer / Accra Meats Ltd",
      acknowledgements: [
        { sn: "2.1", feature: "Safe Power-On & Initialization Sequence" },
        { sn: "2.2", feature: "Emergency Stop (E-Stop) & Safety Interlocks" },
      ],
    })
  })

  it("takes each operator's signature on site, cleared when their row changes", async () => {
    const saved = await saveD113({})
    const cell = { field: "operators", row: 0, column: "operatorSignature" }

    // Drawn and named, never signed in the app.
    expect(
      await refusal(
        signRow({
          ctx: { database, actor: engineer },
          input: {
            recordId: saved.id,
            cell,
            updatedAt: saved.updatedAt.toISOString(),
          },
        })
      )
    ).toEqual([
      { ...cell, message: "Draw the signature and type the signer's name" },
    ])

    const signed = await signRow({
      ctx: { database, actor: engineer },
      input: {
        recordId: saved.id,
        cell,
        updatedAt: saved.updatedAt.toISOString(),
        onSite: { name: " Kwame Asante ", drawing: await upload(engineer) },
      },
    })

    expect(signed.payload.operators).toEqual([
      expect.objectContaining({
        operatorSignature: expect.objectContaining({
          signedBy: "Kwame Asante",
          drawing: expect.stringMatching(/^file:/),
          heldBy: engineer,
        }),
      }),
      expect.not.objectContaining({ operatorSignature: expect.anything() }),
    ])

    // Another row edited: the signature stays.
    const kept = await saveD113({
      operators: [
        { ...operator("Kwame Asante") },
        operator("Efua Mensah", "Requires Re-training"),
      ],
    })

    expect(kept.payload.operators).toEqual([
      expect.objectContaining({ operatorSignature: expect.anything() }),
      expect.anything(),
    ])

    // An operator still to be retrained can't sign yet.
    expect(
      await refusal(
        signRow({
          ctx: { database, actor: engineer },
          input: {
            recordId: kept.id,
            cell: { ...cell, row: 1 },
            updatedAt: kept.updatedAt.toISOString(),
            onSite: { name: "Efua Mensah", drawing: await upload(engineer) },
          },
        })
      )
    ).toEqual([
      expect.objectContaining({
        row: 1,
        message: expect.stringContaining("Completed"),
      }),
    ])

    // Its name changed: the signature clears.
    const renamed = await saveD113({
      operators: [
        operator("Kwame Asante Jnr"),
        operator("Efua Mensah", "Requires Re-training"),
      ],
    })

    expect(renamed.payload.operators).toEqual([
      expect.not.objectContaining({ operatorSignature: expect.anything() }),
      expect.anything(),
    ])
  })

  it("refuses submit with an operator unsigned or to retrain, or a walkthrough before the arrival", async () => {
    const saved = await saveD113({
      walkthroughDate: "2027-01-11",
      operators: [
        operator("Kwame Asante"),
        operator("Efua Mensah", "Requires Re-training"),
      ],
    })

    const errors = await refusal(
      submitRecord({
        ctx: { database, actor: engineer },
        input: { recordId: saved.id },
      })
    )

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "operators",
          message: expect.stringContaining(
            "Retrain each operator and set them to Completed"
          ),
        }),
      ])
    )

    const trained = await signOperators(
      await saveD113({ walkthroughDate: "2027-01-11" })
    )

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: engineer },
          input: { recordId: trained.id },
        })
      )
    ).toEqual([
      {
        field: "walkthroughDate",
        message: "Must be on or after the arrival date, 12 Jan 2027",
      },
    ])

    const unsigned = await saveD113({
      operators: [operator("Kwame Asante"), operator("Efua Mensah Jnr")],
    })

    expect(
      (
        await refusal(
          submitRecord({
            ctx: { database, actor: engineer },
            input: { recordId: unsigned.id },
          })
        )
      ).length
    ).toBeGreaterThan(0)
  })

  it("lets the client sign only with every feature and 4.0 at Yes, and send it back otherwise", async () => {
    const signed = await signOperators(await saveD113({}))

    const submitted = await submitRecord({
      ctx: { database, actor: engineer },
      input: { recordId: signed.id },
    })

    expect(submitted.state).toBe("submitted")
    expect(await told(client)).toEqual([
      "D11.3 is waiting for your signature: Client Rep Signature on Site Acceptance & Training Record, Meat Slicer",
    ])

    // The Field Engineer can't answer for the client.
    await expect(
      saveDraft({
        ctx: { database, actor: engineer },
        input: {
          projectId,
          toolId: "D11.3",
          cycle: 1,
          values: { ...filled, satisfied: "Yes" },
          expectedUpdatedAt: submitted.updatedAt,
        },
      })
    ).rejects.toThrow()

    const doubtful = await answer(submitted, ["Yes", "No"], "Yes")

    expect(
      await refusal(
        signField({
          ctx: { database, actor: client },
          input: { recordId: doubtful.id, fieldKey: "clientSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "acknowledgements",
        message: "Every feature must be acknowledged Yes, or send it back",
      }),
    ])

    const back = await sendBackRecord({
      ctx: { database, actor: client },
      input: {
        recordId: doubtful.id,
        reason: "The E-stop was not shown under load",
      },
    })

    expect(back.state).toBe("draft")
    expect(await told(engineer)).toEqual([
      "D11.3 was sent back to you: Site Acceptance & Training Record on Meat Slicer: The E-stop was not shown under load",
    ])
    expect(await told(pm)).toEqual([
      "D11.3 is open again: Site Acceptance & Training Record on Meat Slicer: The E-stop was not shown under load",
    ])

    // Shown again and submitted; the client accepts and signs.
    const again = await submitRecord({
      ctx: { database, actor: engineer },
      input: { recordId: back.id },
    })

    // Answered afresh each round.
    expect(again.payload).not.toHaveProperty("acknowledgements")
    expect(again.payload).not.toHaveProperty("satisfied")
    const accepted = await answer(again, ["Yes", "Yes"], "Yes")

    const locked = await signField({
      ctx: { database, actor: client },
      input: { recordId: accepted.id, fieldKey: "clientSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(await told(lo)).toEqual([
      "D11.4 is open: Final Handover Certificate on Meat Slicer can be started",
    ])
    expect(
      await systemValuesOf(database, projectId, "D11.3", locked)
    ).toMatchObject({ signedDate: new Date().toISOString().slice(0, 10) })
  })
})
