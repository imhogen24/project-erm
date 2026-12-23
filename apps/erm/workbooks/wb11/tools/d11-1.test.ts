import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { waybillStart } from "@/server/delivery/dispatch-waybill"
import { fileLinkFor } from "@imhogen/engine/files/files"
import type { FileStorage } from "@imhogen/engine/files/storage"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { checkSignature } from "@imhogen/engine/records/check-signature"
import { getRecord } from "@imhogen/engine/records/get-record"
import { StaleRecordError } from "@imhogen/engine/records/record-errors"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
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

let lo: string

let pm: string

let client: string

let other: string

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
async function upload(person: string, contentType = "image/png") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, 'signature.png', 1200, $2, $3, $4) RETURNING id",
    [`key-${Math.random()}`, contentType, person, projectId]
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

const today = new Date().toISOString().slice(0, 10)

const item = (description: string, loaded = "Yes") => ({
  item: description,
  quantity: 1,
  packaging: "Palletized, Ratchet Strapped",
  loaded,
})

const complete: JsonObject = {
  dispatchOfficer: "Comfort Nyarko",
  dispatchDate: today,
  dispatchTime: "07:30",
  targetDate: today,
  deliveryAddress: "Plot 12, Tema Industrial Area",
  siteContact: "Ama Mensah, 0244318075",
  transportCompany: "IMHOGEN Internal",
  driverName: "Kwame Asante",
  driverPhone: "0201234567",
  vehicleRegistration: "AS-1234-24",
  vehicleType: "3-Ton Flatbed",
  cargo: [item("Main Machine Assembly"), item("Spare Parts Box")],
}

async function saveD111(values: JsonObject) {
  const { rows: found } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D11.1'",
    [projectId]
  )

  const existing =
    found[0] &&
    (await getRecord({
      ctx: { database, actor: lo },
      input: { recordId: found[0].id },
    }))

  return saveDraft({
    ctx: { database, actor: lo },
    input: {
      projectId,
      toolId: "D11.1",
      cycle: 1,
      values: { ...complete, ...values },
      ...(existing && { expectedUpdatedAt: existing.updatedAt }),
    },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
  )

  projectId = rows[0]!.id
  lo = await addPerson("Comfort Nyarko", ["LO"])
  pm = await addPerson("Abena Boateng", ["PM"])
  client = await addPerson("Ama Mensah", ["Client"])
  other = await addPerson("Kofi Ofori", ["IO"])

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, submission, received_at, project_id) SELECT request_id, service_track, $2, now(), id FROM projects WHERE id = $1",
    [
      projectId,
      JSON.stringify({
        organization_name: "Accra Meats Ltd",
        contact_person: "Ama Mensah",
        phone_number: "0244318075",
      }),
    ]
  )

  // D9.8 locked: Workbook 11 opens.
  for (const tool of ["D7.7", "D8.6", "D9.7"]) {
    await lock(tool)
  }

  await lock("D9.8", {
    targetDate: "2027-01-15",
    location: "Plot 12, Tema Industrial Area",
  })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D11.1 Dispatch Schedule & Transport Waybill", () => {
  it("opens after D9.8 locks, starting on D9.8's delivery details and the client's contact", async () => {
    expect(await toolStatus(database, projectId, "D11.1")).toMatchObject({
      missing: [],
    })
    expect(await waybillStart(database, projectId)).toEqual({
      dispatchOfficer: "Comfort Nyarko",
      targetDate: "2027-01-15",
      deliveryAddress: "Plot 12, Tema Industrial Area",
      siteContact: "Ama Mensah, 0244318075",
    })
  })

  it("keeps the driver from signing until the waybill is complete and every item is loaded", async () => {
    const draft = await saveD111({
      vehicleType: "",
      targetDate: "2020-01-01",
      cargo: [item("Main Machine Assembly"), item("Spare Parts Box", "No")],
    })

    expect(
      await refusal(
        checkSignature({
          ctx: { database, actor: lo },
          input: { recordId: draft.id, fieldKey: "driverSignature" },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "vehicleType", message: "Required" }),
      ])
    )

    const filled = await saveD111({
      targetDate: "2020-01-01",
      cargo: [item("Main Machine Assembly"), item("Spare Parts Box", "No")],
    })

    expect(
      await refusal(
        checkSignature({
          ctx: { database, actor: lo },
          input: { recordId: filled.id, fieldKey: "driverSignature" },
        })
      )
    ).toEqual([
      {
        field: "targetDate",
        message: "Must be on or after the Dispatch Date",
      },
    ])

    const late = await saveD111({
      cargo: [item("Main Machine Assembly"), item("Spare Parts Box", "No")],
    })

    expect(
      await refusal(
        checkSignature({
          ctx: { database, actor: lo },
          input: { recordId: late.id, fieldKey: "driverSignature" },
        })
      )
    ).toEqual([
      expect.objectContaining({
        message: "Every item must be loaded before the driver signs: Item 3.2",
      }),
    ])
  })

  it("takes the driver's drawn signature on the LO's screen, and an edit clears it", async () => {
    const draft = await saveD111({})

    await checkSignature({
      ctx: { database, actor: lo },
      input: { recordId: draft.id, fieldKey: "driverSignature" },
    })

    // Signed in the app, with no drawing, it is refused.
    expect(
      await refusal(
        signField({
          ctx: { database, actor: lo },
          input: { recordId: draft.id, fieldKey: "driverSignature" },
        })
      )
    ).toEqual([expect.objectContaining({ field: "driverSignature" })])

    // A drawing someone else uploaded is refused.
    expect(
      await refusal(
        signField({
          ctx: { database, actor: lo },
          input: {
            recordId: draft.id,
            fieldKey: "driverSignature",
            given: {
              name: "Kwame Asante",
              drawing: await upload(other),
            },
          },
        })
      )
    ).toEqual([{ field: "drawing", message: "Draw the signature again" }])

    // The dispatcher signs after the driver.
    await expect(
      signField({
        ctx: { database, actor: lo },
        input: { recordId: draft.id, fieldKey: "dispatcherSignature" },
      })
    ).rejects.toThrow("IMHOGEN Dispatcher is signed after Driver Signature")

    const drawing = await upload(lo)

    const signed = await signField({
      ctx: { database, actor: lo },
      input: {
        recordId: draft.id,
        fieldKey: "driverSignature",
        given: { name: "Kwame Asante", drawing },
      },
    })

    expect(signed.state).toBe("draft")
    expect(signed.payload.driverSignature).toMatchObject({
      signedBy: "Kwame Asante",
      drawing,
      heldBy: lo,
    })

    // The drawing opens through the record, as its other files do.
    const storage: FileStorage = {
      signedLink: async (key) => `https://files.test/${key}`,
      read: async () => Buffer.from(""),
      write: async () => "",
      remove: async () => undefined,
    }

    expect(
      await fileLinkFor(database, pm, signed.id, drawing, {
        uploadthing: storage,
      })
    ).toMatch(/^https:\/\/files\.test\/key-/)
    expect(
      await systemValuesOf(database, projectId, "D11.1", signed)
    ).toMatchObject({ driverSignedDate: today })

    const edited = await saveD111({ vehicleType: "5-Ton Flatbed" })

    expect(edited.payload.driverSignature).toBeUndefined()

    // A blank name is refused, and so is a record changed since the pad
    // opened on it.
    expect(
      await refusal(
        signField({
          ctx: { database, actor: lo },
          input: {
            recordId: draft.id,
            fieldKey: "driverSignature",
            given: {
              name: "   ",
              drawing,
            },
          },
        })
      )
    ).toEqual([{ field: "driverSignature", message: "Type the signer's name" }])

    await expect(
      signField({
        ctx: { database, actor: lo },
        input: {
          recordId: draft.id,
          fieldKey: "driverSignature",
          given: {
            name: "Kwame Asante",
            drawing,
            updatedAt: signed.updatedAt.toISOString(),
          },
        },
      })
    ).rejects.toBeInstanceOf(StaleRecordError)
  })

  it("locks on the dispatcher's signature and tells the client and the PM", async () => {
    const draft = await saveD111({})

    await signField({
      ctx: { database, actor: lo },
      input: {
        recordId: draft.id,
        fieldKey: "driverSignature",
        given: {
          name: "Kwame Asante",
          drawing: await upload(lo),
        },
      },
    })

    const locked = await signField({
      ctx: { database, actor: lo },
      input: { recordId: draft.id, fieldKey: "dispatcherSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(
      await systemValuesOf(database, projectId, "D11.1", locked)
    ).toMatchObject({
      projectClient: "Meat Slicer / Accra Meats Ltd",
      driverSignedDate: today,
      dispatchSignedDate: today,
    })

    for (const person of [client, pm]) {
      const notices = await listNotifications(database, person, {
        unreadOnly: true,
      })

      expect(notices.map((notice) => notice.text)).toContain(
        "Dispatch Schedule & Transport Waybill on Meat Slicer: The machine is on its way, due " +
          new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }) +
          ". Driver: Kwame Asante, 0201234567. Vehicle: AS-1234-24."
      )
    }
  })
})
