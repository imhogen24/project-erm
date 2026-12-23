import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { trainingModules } from "@/lib/training-syllabus"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { systemValuesOf } from "@/server/records/system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import { trainingStart } from "@/server/support/training-syllabus"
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

let lfe: string

let pm: string

let fo: string

let he: string

let client: string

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

async function lock(toolId: string, payload: JsonObject = {}) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, $2, 1, 'locked', $3, now())",
    [projectId, toolId, payload]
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

const filled = (rows: JsonObject[]) =>
  rows.map((row) => ({
    ...row,
    duration: "30 Mins",
    preparation: "None",
  }))

async function saved(values: JsonObject = {}) {
  const start = await trainingStart(database, projectId)

  return saveDraft({
    ctx: { database, actor: lfe },
    input: {
      projectId,
      toolId: "D12.1",
      cycle: 1,
      values: {
        ...start,
        scheduledDate: today,
        audience: "Machine Operators & Floor Managers",
        // SAFETY: the start builds the modules as rows.
        modules: filled(start.modules as JsonObject[]),
        clientAgreed: "Yes",
        ...values,
      },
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
  lfe = await addPerson("Prince Ayivor", ["LFE"])
  pm = await addPerson("Abena Boateng", ["PM"])
  fo = await addPerson("Esi Badu", ["FO"])
  he = await addPerson("Kofi Owusu", ["HE"])
  client = await addPerson("Ama Mensah", ["Client"])

  await lock("D11.1", { deliveryAddress: "Plot 12, Kumasi Industrial Area" })
})

afterAll(async () => {
  await database.pool.end()
})

describe("D12.1 Operator Training Syllabus & Schedule", () => {
  it("opens once both D10.6 and D11.5 are locked, telling the LFE when the second locks", async () => {
    expect(
      (await toolStatus(database, projectId, "D12.1")).missing.length
    ).toBeGreaterThan(0)

    await lock("D10.6")
    expect(
      (await toolStatus(database, projectId, "D12.1")).missing.length
    ).toBeGreaterThan(0)

    // D11.5 locks through the app: the FO submits, the HE signs.
    for (const toolId of ["D9.8", "D11.2", "D11.3", "D11.4"]) {
      await lock(toolId)
    }

    const billing = await saveDraft({
      ctx: { database, actor: fo },
      input: {
        projectId,
        toolId: "D11.5",
        cycle: 1,
        values: {
          projectManager: "Abena Boateng",
          noticeDate: today,
          contractValue: 250000,
          handoverVerified: "Yes",
          invoiceAuthorized: "Yes",
          paymentTerms: "Net 15 Days",
          phaseClosed: "Yes",
        },
      },
    })

    await signField({
      ctx: { database, actor: he },
      input: {
        recordId: (
          await submitRecord({
            ctx: { database, actor: fo },
            input: { recordId: billing.id },
          })
        ).id,
        fieldKey: "heSignature",
      },
    })

    expect(await toolStatus(database, projectId, "D12.1")).toMatchObject({
      missing: [],
    })
    expect(await told(lfe)).toContain(
      "D12.1 is open: Operator Training Syllabus & Schedule on Meat Slicer can be started"
    )
  })

  describe("once open", () => {
    beforeEach(async () => {
      await lock("D10.6")
      await lock("D11.5")
    })

    it("starts on the project's LFE, D11.1's address and the sheet's four modules", async () => {
      expect(await trainingStart(database, projectId)).toEqual({
        leadTrainer: "Prince Ayivor",
        siteLocation: "Plot 12, Kumasi Industrial Area",
        modules: trainingModules,
      })
      expect(
        await systemValuesOf(database, projectId, "D12.1", null)
      ).toMatchObject({ projectName: "Meat Slicer" })
    })

    it("refuses a past date or a No in 3.0, and takes a module the LFE adds", async () => {
      const past = await saved({ scheduledDate: "2026-01-05" })

      expect(
        await refusal(
          submitRecord({
            ctx: { database, actor: lfe },
            input: { recordId: past.id },
          })
        )
      ).toEqual([
        { field: "scheduledDate", message: "The date can't be in the past" },
      ])

      const notAgreed = await saveDraft({
        ctx: { database, actor: lfe },
        input: {
          projectId,
          toolId: "D12.1",
          cycle: 1,
          expectedUpdatedAt: past.updatedAt,
          values: { ...past.payload, scheduledDate: today, clientAgreed: "No" },
        },
      })

      expect(
        await refusal(
          submitRecord({
            ctx: { database, actor: lfe },
            input: { recordId: notAgreed.id },
          })
        )
      ).toEqual([
        {
          field: "clientAgreed",
          message:
            "Answer Yes once the client has agreed to the syllabus and their operators are free",
        },
      ])

      const start = await trainingStart(database, projectId)

      const added = await saveDraft({
        ctx: { database, actor: lfe },
        input: {
          projectId,
          toolId: "D12.1",
          cycle: 1,
          expectedUpdatedAt: notAgreed.updatedAt,
          values: {
            ...notAgreed.payload,
            clientAgreed: "Yes",
            modules: filled([
              // SAFETY: the start builds the modules as rows.
              ...(start.modules as JsonObject[]),
              { module: "Emergency Recovery", topics: "Clearing a jam." },
            ]),
          },
        },
      })

      expect(
        (
          await submitRecord({
            ctx: { database, actor: lfe },
            input: { recordId: added.id },
          })
        ).payload.modules
      ).toHaveLength(5)
    })

    it("asks the PM to sign; the signature locks it and tells the client the training date", async () => {
      const record = await submitRecord({
        ctx: { database, actor: lfe },
        input: { recordId: (await saved()).id },
      })

      expect(await told(pm)).toEqual([
        "D12.1 is waiting for your signature: Project Manager Signature on Operator Training Syllabus & Schedule, Meat Slicer",
      ])

      const locked = await signField({
        ctx: { database, actor: pm },
        input: { recordId: record.id, fieldKey: "pmSignature" },
      })

      expect(locked.state).toBe("locked")
      expect(await told(client)).toContain(
        `D12.1 is approved: Operator Training Syllabus & Schedule on Meat Slicer: Your operators' training is on ${shownDay(today)}. The syllabus is on your dashboard.`
      )
      expect(
        await systemValuesOf(database, projectId, "D12.1", locked)
      ).toEqual({ projectName: "Meat Slicer", signedDate: today })
    })

    it("can be sent back by the PM", async () => {
      const record = await submitRecord({
        ctx: { database, actor: lfe },
        input: { recordId: (await saved()).id },
      })

      const back = await sendBackRecord({
        ctx: { database, actor: pm },
        input: { recordId: record.id, reason: "Add the client's shift times" },
      })

      expect(back.state).toBe("draft")
      expect(await told(lfe)).toContain(
        "D12.1 was sent back to you: Operator Training Syllabus & Schedule on Meat Slicer: Add the client's shift times"
      )
    })
  })
})
