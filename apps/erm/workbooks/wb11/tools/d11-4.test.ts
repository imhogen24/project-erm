import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { handoverTerms } from "@/lib/handover-certificate"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { certificateStart } from "@/server/delivery/handover-certificate"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { rollBackWorkbook } from "@/server/rollbacks/rollbacks"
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

let client: string

let he: string

let pm: string

let fo: string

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

async function submitted(values: JsonObject = {}) {
  const start = await certificateStart(database, projectId)

  const saved = await saveDraft({
    ctx: { database, actor: lo },
    input: {
      projectId,
      toolId: "D11.4",
      cycle: 1,
      values: { ...start, deliveryDate: "2026-12-01", ...values },
    },
  })

  return submitRecord({
    ctx: { database, actor: lo },
    input: { recordId: saved.id },
  })
}

const told = async (person: string) =>
  (await listNotifications(database, person, { unreadOnly: true })).map(
    (notice) => `${notice.title}: ${notice.text}`
  )

async function handedOver() {
  const { rows } = await database.pool.query<{
    handover: string | null
    warranty: string | null
  }>(
    "SELECT handover_date::text AS handover, warranty_start_date::text AS warranty FROM projects WHERE id = $1",
    [projectId]
  )

  return rows[0]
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
  client = await addPerson("Ama Mensah", ["Client"])
  he = await addPerson("Kofi Owusu", ["HE"])
  pm = await addPerson("Abena Boateng", ["PM"])
  fo = await addPerson("Esi Badu", ["FO"])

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

  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8", "D11.2", "D11.3"]) {
    await lock(tool)
  }

  await lock("D11.1", { deliveryAddress: "Plot 14, Spintex Road, Accra" })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D11.4 Final Handover Certificate", () => {
  it("opens after D11.3 locks, starting on the PM, the client's contact, D11.1's address and the sheet's terms", async () => {
    expect(await toolStatus(database, projectId, "D11.4")).toMatchObject({
      missing: [],
    })
    expect(await certificateStart(database, projectId)).toEqual({
      leadPm: "Abena Boateng",
      signatory: "Ama Mensah",
      installationSite: "Plot 14, Spintex Road, Accra",
      term1: handoverTerms[0],
      term2: handoverTerms[1],
      term3: handoverTerms[2],
      term4: handoverTerms[3],
      term5: handoverTerms[4],
    })

    const record = await submitted({ term5: "5. Warranty starts today." })

    expect(record.payload).toMatchObject({ term5: "5. Warranty starts today." })
    expect(await systemValuesOf(database, projectId, "D11.4", record)).toEqual({
      projectName: "Meat Slicer",
      clientOrganization: "Accra Meats Ltd",
    })
  })

  it("refuses a delivery date after today", async () => {
    expect(
      await refusal(
        saveDraft({
          ctx: { database, actor: lo },
          input: {
            projectId,
            toolId: "D11.4",
            cycle: 1,
            values: {
              ...(await certificateStart(database, projectId)),
              deliveryDate: "2999-01-01",
            },
          },
        })
      )
    ).toEqual([
      { field: "deliveryDate", message: "The date can't be in the future" },
    ])
  })

  it("is signed by the client, then countersigned by the HE, which records the handover and the warranty start", async () => {
    const record = await submitted()

    expect(await told(client)).toEqual([
      "D11.4 is waiting for your signature: Client Authorized Signature on Final Handover Certificate, Meat Slicer",
    ])

    // The HE signs only after the client.
    await expect(
      signField({
        ctx: { database, actor: he },
        input: { recordId: record.id, fieldKey: "heSignature" },
      })
    ).rejects.toThrow()

    const clientSigned = await signField({
      ctx: { database, actor: client },
      input: { recordId: record.id, fieldKey: "clientSignature" },
    })

    expect(clientSigned.state).toBe("submitted")
    expect(await told(he)).toEqual([
      "D11.4 is waiting for your signature: IMHOGEN Lead Field Engineer on Final Handover Certificate, Meat Slicer",
    ])
    expect(await handedOver()).toEqual({ handover: null, warranty: null })

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: record.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")
    expect(await handedOver()).toEqual({ handover: today, warranty: today })
    expect(await told(fo)).toEqual([
      "D11.5 is open: Final Billing Authorization on Meat Slicer can be started",
    ])
    expect(await told(client)).toContainEqual(
      `D11.4 is approved: Final Handover Certificate on Meat Slicer: The machine is handed over to you. Its warranty starts on ${shownDay(today)}.`
    )
    expect(
      await systemValuesOf(database, projectId, "D11.4", locked)
    ).toMatchObject({ clientSignedDate: today, heSignedDate: today })
  })

  it("can be sent back by the client, or by the HE after the client signed", async () => {
    const record = await submitted()

    const back = await sendBackRecord({
      ctx: { database, actor: client },
      input: {
        recordId: record.id,
        reason: "The installation site is our second plant",
      },
    })

    expect(back.state).toBe("draft")
    expect(await told(lo)).toEqual([
      "D11.4 was sent back to you: Final Handover Certificate on Meat Slicer: The installation site is our second plant",
    ])

    const again = await submitRecord({
      ctx: { database, actor: lo },
      input: { recordId: back.id },
    })

    await signField({
      ctx: { database, actor: client },
      input: { recordId: again.id, fieldKey: "clientSignature" },
    })

    const heBack = await sendBackRecord({
      ctx: { database, actor: he },
      input: { recordId: again.id, reason: "The delivery date is wrong" },
    })

    expect(heBack.state).toBe("draft")
    expect(await handedOver()).toEqual({ handover: null, warranty: null })

    // Corrected, the client signs again.
    const corrected = await saveDraft({
      ctx: { database, actor: lo },
      input: {
        projectId,
        toolId: "D11.4",
        cycle: 1,
        values: {
          ...(await certificateStart(database, projectId)),
          deliveryDate: "2026-12-02",
        },
        expectedUpdatedAt: heBack.updatedAt,
      },
    })

    expect(
      (
        await getRecord({
          ctx: { database, actor: lo },
          input: { recordId: corrected.id },
        })
      ).payload.clientSignature
    ).toBeUndefined()
  })

  it("clears the handover and warranty start when a rollback reopens Workbook 10", async () => {
    await lock("D10.6")

    const record = await submitted()

    await signField({
      ctx: { database, actor: client },
      input: { recordId: record.id, fieldKey: "clientSignature" },
    })
    await signField({
      ctx: { database, actor: he },
      input: { recordId: record.id, fieldKey: "heSignature" },
    })
    expect(await handedOver()).toEqual({ handover: today, warranty: today })

    await rollBackWorkbook(database, pm, {
      projectId,
      toWorkbook: 10,
      reason: "The machine went back to the workshop",
    })

    expect(await handedOver()).toEqual({ handover: null, warranty: null })
  })
})
