import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Role } from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import {
  decideChange,
  requestChange,
} from "@imhogen/engine/change-requests/change-requests"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { unsafeTransitionRecord } from "@imhogen/engine/records/transition-record"
import { registerTestTools } from "@/server/tools/testing"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"

import { getDocumentControl } from "@imhogen/engine/document-control"

const database = createTestDatabase()

// A test D1.3, open on a new project. On D1.3 the OM writes and the PM
// approves.
registerTestTools({ wb01: ["D1.3"] })

loadUnorderedWorkflow({ wb01: ["D1.3"] })

let projectId: string

async function addPerson(name: string, held: Role[] = []) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase()}-${Math.random()}@example.com`]
  )

  for (const role of held) {
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
      [rows[0]!.id, projectId, role]
    )
  }

  return rows[0]!.id
}

function draft(actor: string) {
  return saveDraft({
    ctx: { database, actor },
    input: {
      projectId,
      toolId: "D1.3",
      cycle: 1,
      values: { note: "Site visit booked" },
    },
  })
}

function block(actor: string, recordId: string) {
  return getDocumentControl(database, actor, recordId)
}

beforeEach(async () => {
  await resetTestData(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Boiler', 'T1-1789787898386', 'Tier_1') RETURNING id"
  )

  projectId = rows[0]!.id
})

afterAll(async () => {
  await database.pool.end()
})

describe("date checked, date approved and iteration", () => {
  it("are empty, on iteration 1, until the first review", async () => {
    const om = await addPerson("Efua", ["OM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })

    expect(await block(om, record.id)).toMatchObject({
      checkedAt: null,
      approvedAt: null,
      iteration: 1,
    })
  })

  it("date a rejection as checked and count it as an iteration", async () => {
    const om = await addPerson("Efua", ["OM"])
    const reviewer = await addPerson("Esi", ["OM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await unsafeTransitionRecord({
      ctx: { database, actor: reviewer },
      input: { recordId: record.id, to: "draft" },
    })

    const control = await block(om, record.id)

    expect(control.checkedAt).toBeInstanceOf(Date)
    expect(control.approvedAt).toBeNull()
    expect(control.iteration).toBe(2)
  })

  it("date the approval as checked and approved, keeping the count", async () => {
    const om = await addPerson("Efua", ["OM"])
    const reviewer = await addPerson("Esi", ["OM"])
    const pm = await addPerson("Ama", ["PM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await unsafeTransitionRecord({
      ctx: { database, actor: reviewer },
      input: { recordId: record.id, to: "draft" },
    })

    const rejected = (await block(om, record.id)).checkedAt!

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await approveRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    const control = await block(om, record.id)

    expect(control.approvedAt).toBeInstanceOf(Date)
    // The latest review, the approval, not the rejection before it.
    expect(control.checkedAt!.getTime()).toBeGreaterThan(rejected.getTime())
    expect(control.iteration).toBe(2)
  })

  it("do not count the submitter taking their own work back", async () => {
    const om = await addPerson("Efua", ["OM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await unsafeTransitionRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id, to: "draft" },
    })

    expect(await block(om, record.id)).toMatchObject({
      checkedAt: null,
      iteration: 1,
    })
  })

  it("count a change request that reopens a locked record once it is locked again", async () => {
    const om = await addPerson("Efua", ["OM"])
    const pm = await addPerson("Ama", ["PM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await approveRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    expect((await block(om, record.id)).iteration).toBe(1)

    const request = await requestChange({
      ctx: { database, actor: om },
      input: { recordId: record.id, reason: "Wrong date" },
    })

    await decideChange({
      ctx: { database, actor: pm },
      input: { requestId: request.id, decision: { outcome: "approved" } },
    })

    // Reopened but not yet locked again: still the same version.
    expect((await block(om, record.id)).iteration).toBe(1)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await approveRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    expect((await block(om, record.id)).iteration).toBe(2)
  })

  it("add change requests to rejections", async () => {
    const om = await addPerson("Efua", ["OM"])
    const reviewer = await addPerson("Esi", ["OM"])
    const pm = await addPerson("Ama", ["PM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await unsafeTransitionRecord({
      ctx: { database, actor: reviewer },
      input: { recordId: record.id, to: "draft" },
    })
    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await approveRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    for (const reason of ["Wrong date", "Wrong site"]) {
      const request = await requestChange({
        ctx: { database, actor: om },
        input: { recordId: record.id, reason },
      })

      await decideChange({
        ctx: { database, actor: pm },
        input: { requestId: request.id, decision: { outcome: "approved" } },
      })
      await submitRecord({
        ctx: { database, actor: om },
        input: { recordId: record.id },
      })
      await approveRecord({
        ctx: { database, actor: pm },
        input: { recordId: record.id },
      })
    }

    expect((await block(om, record.id)).iteration).toBe(4)
  })

  it("do not count a change request the PM rejects", async () => {
    const om = await addPerson("Efua", ["OM"])
    const pm = await addPerson("Ama", ["PM"])
    const record = await draft(om)

    await submitRecord({
      ctx: { database, actor: om },
      input: { recordId: record.id },
    })
    await approveRecord({
      ctx: { database, actor: pm },
      input: { recordId: record.id },
    })

    const request = await requestChange({
      ctx: { database, actor: om },
      input: { recordId: record.id, reason: "Wrong date" },
    })

    await decideChange({
      ctx: { database, actor: pm },
      input: {
        requestId: request.id,
        decision: {
          outcome: "rejected",
          reason: "The date is right",
        },
      },
    })

    expect((await block(om, record.id)).iteration).toBe(1)
  })
})
