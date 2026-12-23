import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { FormValues } from "@imhogen/engine/fields/values"
import { createFakeTransport, type FakeTransport } from "@/server/email/email"
import { sectionsOf } from "@/server/pdf/record-document"
import { can } from "@imhogen/engine/permissions"
import { clientEmailOf } from "@/server/records/client-email"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import {
  PresentationNotReadyError,
  presentationInviteStart,
  presentationInviteValues,
  sendPresentationInvite,
} from "@/server/review/presentation-invite"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d62 } from "./d6-2"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const CLIENT_EMAIL = "kwaku@asantemills.test"

const NOW = new Date("2027-04-19T09:00:00Z")

let projectId: string

let pm: string

let transport: FakeTransport

async function addProject(track = "Tier_1") {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
  )

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, project_id, submission) VALUES ($1, $2, $3, $4)",
    [
      requestId,
      track,
      rows[0]!.id,
      {
        organization_name: "Asante Mills",
        contact_person: "Kwaku Ampofo",
        email: CLIENT_EMAIL,
      },
    ]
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

async function addRecord(toolId: string) {
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, 1, 'locked', '{}', $3, $3)",
    [projectId, toolId, "2027-01-06T09:00:00Z"]
  )
}

// P6.2 to D6.1 locked, which opens D6.2, unless `withD61` is false.
async function unblocked(withD61 = true) {
  for (const toolId of [
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
  ]) {
    await addRecord(toolId)
  }

  if (withD61) {
    await addRecord("D6.1")
  }
}

// The start with 1.0 filled in, and `extra` over it.
async function ready(extra: JsonObject = {}): Promise<JsonObject> {
  return {
    ...(await presentationInviteStart(database, projectId)),
    proposedDate: "2027-04-20",
    meetingTime: "10:00",
    platform: "HQ / Google Meet",
    leadPresenter: "Ama Owusu",
    ...extra,
  }
}

async function draft(values: JsonObject, expectedUpdatedAt?: Date) {
  return saveDraft({
    ctx: { database, actor: pm },
    input: {
      projectId,
      toolId: "D6.2",
      cycle: 1,
      values,
      expectedUpdatedAt,
    },
  })
}

function send(recordId: string) {
  return sendPresentationInvite(database, pm, recordId, {
    transport,
    now: NOW,
  })
}

function icsOf(index: number) {
  return String(transport.sent[index]!.attachments![0]!.content)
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
  vi.stubEnv("EMAIL_FROM", "IMHOGEN <noreply@admin.imhogen.com>")

  transport = createFakeTransport()
  projectId = await addProject()
  pm = await addPerson("Ama Owusu", ["PM"])
  await unblocked()
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await database.pool.end()
})

describe("D6.2 presentation meeting invite", () => {
  it("opens in round 1 once D6.1 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.2"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.1")

    expect(await open()).toEqual([{ toolId: "D6.2", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.2")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the PM write it; the client, LE, AE, LD, LO and CR read it; nobody approves it", async () => {
    expect(await can(database, pm, projectId, "D6.2", "write")).toBe(true)
    expect(await can(database, pm, projectId, "D6.2", "approve")).toBe(false)

    for (const role of ["Client", "LE", "AE", "LD", "LO", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.2", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.2", "write")).toBe(
        false
      )
    }
  })

  it("starts with the client contact as attendee and the sheet's script, the date and time left to fill", async () => {
    const start = await presentationInviteStart(database, projectId)

    expect(start.clientAttendees).toBe("Kwaku Ampofo")
    expect(start.script).toContain("Dear Asante Mills")
    expect(start.script).toContain("solutions developed for Meat Slicer.")
    expect(start.script).toContain(
      "2. 3D Model Walkthrough & Operational Explanation (20 mins)"
    )
    expect(start.script).toContain(
      "Please confirm if [Date/Time] works for your primary decision-makers."
    )
    expect(start.script).toContain("Ama Owusu | IMHOGEN LTD")
  })

  it("emails the client a 45-minute calendar invite, fills in the date and time, and leaves D6.2 a draft", async () => {
    const record = await draft(await ready())
    const sent = await send(record.id)

    expect(sent.state).toBe("draft")
    expect(transport.sent).toHaveLength(1)

    const email = transport.sent[0]!

    expect(email.to).toBe(CLIENT_EMAIL)
    expect(email.cc).toEqual(["ama.owusu@imhogen.test"])
    expect(email.subject).toBe("Design Presentation Meeting: Meat Slicer")
    expect(email.text).toMatch(
      /Please confirm if Tue,? 20 Apr 2027, 10:00 GMT works/
    )
    expect(email.text).toContain("Lead presenter: Ama Owusu")
    expect(icsOf(0)).toContain("DTSTART:20270420T100000Z")
    expect(icsOf(0)).toContain("DTEND:20270420T104500Z")
    expect(icsOf(0)).toContain("SEQUENCE:0")

    expect(presentationInviteValues(sent.payload).inviteSent).toMatch(
      /^Sent 19 Apr 2027, 09:00, for Tue,? 20 Apr 2027, 10:00 GMT$/
    )

    // Pressed again unchanged, nothing more goes.
    await send(record.id)
    expect(transport.sent).toHaveLength(1)
  })

  it("sends an update to the same meeting after the time changes", async () => {
    const record = await draft(await ready())
    const sent = await send(record.id)

    const moved = await draft(
      {
        ...(await ready({ meetingTime: "14:30" })),
        script: sent.payload.script ?? null,
      },
      sent.updatedAt
    )

    const updated = await send(moved.id)

    expect(transport.sent).toHaveLength(2)
    expect(icsOf(1)).toContain(`UID:${record.id}@erm.imhogen`)
    expect(icsOf(1)).toContain("SEQUENCE:1")
    expect(icsOf(1)).toContain("DTSTART:20270420T143000Z")
    expect(updated.payload.script).toMatch(/if Tue,? 20 Apr 2027, 14:30 GMT/)
    expect(updated.payload.script).not.toContain("10:00 GMT")
  })

  it("refuses Submit after the meeting moves until the invite goes again", async () => {
    const answers = { inviteAccepted: "Yes", deckReady: "Yes" }
    const sent = await send((await draft(await ready(answers))).id)

    const moved = await draft(
      {
        ...(await ready({ ...answers, meetingTime: "14:30" })),
        script: sent.payload.script ?? null,
      },
      sent.updatedAt
    )

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: moved.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "inviteSent",
        message: "The invite changed since it went; send it again",
      }),
    ])

    await send(moved.id)

    expect(
      (
        await submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: moved.id },
        })
      ).state
    ).toBe("locked")
  })

  it("keeps an edit made while the email was going, and leaves it unsent", async () => {
    const record = await draft(await ready())
    let edited = false

    const editing = {
      name: "editing",
      send: async (message: Parameters<FakeTransport["send"]>[0]) => {
        transport.sent.push(message)

        if (!edited) {
          edited = true

          const { rows } = await database.pool.query<{ updated_at: Date }>(
            "SELECT updated_at FROM tool_records WHERE id = $1",
            [record.id]
          )

          const current = await draft(
            await ready({ platform: "Site visit" }),
            rows[0]!.updated_at
          )

          expect(current.payload.platform).toBe("Site visit")
        }

        return { id: `fake-${transport.sent.length}` }
      },
    }

    const after = await sendPresentationInvite(database, pm, record.id, {
      transport: editing,
      now: NOW,
    })

    expect(after.payload.platform).toBe("Site visit")
    expect(after.payload.inviteSentAt).toBeUndefined()
    expect(after.payload.script).toContain("[Date/Time]")
  })

  it("refuses to send without the lead presenter, saying so", async () => {
    const values = await ready()

    delete values.leadPresenter

    const record = await draft(values)

    await expect(send(record.id)).rejects.toThrow(PresentationNotReadyError)
    await expect(send(record.id)).rejects.toThrow("choose the lead presenter")
    expect(transport.sent).toEqual([])
  })

  it("refuses Submit before the invite goes or while a 3.0 answer is No, then locks", async () => {
    const answered = await ready({ inviteAccepted: "Yes", deckReady: "No" })
    const record = await draft(answered)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: record.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: "Send the invite to the client first",
        }),
      ])
    )

    const sent = await send(record.id)

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: pm },
          input: { recordId: sent.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        field: "deckReady",
        message: "Answer Yes once the presentation deck is ready",
      }),
    ])

    const yes = await draft(
      { ...answered, script: sent.payload.script ?? null, deckReady: "Yes" },
      sent.updatedAt
    )

    const locked = await submitRecord({
      ctx: { database, actor: pm },
      input: { recordId: yes.id },
    })

    expect(locked.state).toBe("locked")
  })

  it("shows the client the invite with the meeting's details", async () => {
    const sent = await send((await draft(await ready())).id)

    const email = await clientEmailOf(database, {
      tool: d62,
      // SAFETY: a saved payload holds what the form holds.
      values: sent.payload as FormValues,
      projectName: "Meat Slicer",
      preparedBy: null,
      previews: {},
      recordId: sent.id,
    })

    expect(email?.subject).toBe("Design Presentation Meeting: Meat Slicer")
    expect(email?.facts.map((fact) => fact.label)).toEqual([
      "Proposed Date",
      "Time",
      "Platform / Location",
      "Lead Presenter",
      "Required Client Attendees",
    ])
  })

  it("prints every section in the PDF", async () => {
    const sent = await send((await draft(await ready())).id)

    const titles = sectionsOf(d62, sent.payload).map((section) => section.title)

    expect(titles).toEqual(
      expect.arrayContaining([
        "1.0 Meeting metadata",
        "2.0 Standard invite script",
        "3.0 Scheduling verification",
      ])
    )
  })
})
