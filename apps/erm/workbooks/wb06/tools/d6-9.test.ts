import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { revisedFiles } from "@/lib/revised-tdp"
import { FAIL, NO, PASS, YES, revisionChecks } from "@/lib/revision-qa"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { sectionsOf } from "@/server/pdf/record-document"
import { recordContent } from "@/server/pdf/record-pdf"
import { can } from "@imhogen/engine/permissions"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { updateRecord } from "@imhogen/engine/records/update-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { revisionQaValues } from "@/server/review/revision-qa"
import { tools } from "@imhogen/engine/tools/registry"
import { availableTools } from "@imhogen/engine/workflow/workflow"
import { wb06 } from "@/server/workflow/wb06"
import { allTools } from "@/workbooks"

import { d69 } from "./d6-9"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let draftsman: string

let engineer: string

let head: string

async function addProject(track = "Tier_1") {
  const requestId = `PMI-${Math.round(Math.random() * 1e12)}`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [requestId, track]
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

async function addRecord(toolId: string, payload: JsonObject = {}, cycle = 1) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, $3, 'locked', $4, $5, $5) RETURNING id",
    [projectId, toolId, cycle, payload, "2027-01-06T09:00:00Z"]
  )

  return rows[0]!.id
}

// P6.2 to D6.7 locked, and D6.8 too unless `withD68` is false. Returns
// D6.8's record.
async function unblocked(withD68 = true) {
  for (const toolId of [
    "P6.2",
    "D6.5.1",
    "D6.5.2a",
    "D6.5.2",
    "D6.5.3",
    "D6.5.4",
    "D6.1",
    "D6.2",
    "D6.3",
    "D6.4",
    "D6.5",
    "D6.6",
    "D6.7",
  ]) {
    await addRecord(toolId)
  }

  return withD68
    ? addRecord("D6.8", {
        newVersion: "v2.0",
        archived: YES,
        readyForQa: YES,
      })
    : undefined
}

// The four checks, each Pass unless its place is in `failed`, where it is
// Fail with a comment unless `silent`.
function checks(failed: number[] = [], silent = false) {
  return revisionChecks.map((row, index) =>
    failed.includes(index)
      ? {
          ...row,
          status: FAIL,
          ...(!silent && { comments: "Hinge bracket clashes with the lid" }),
        }
      : { ...row, status: PASS }
  )
}

async function addFile(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO files (storage, key, name, size, content_type, uploaded_by, project_id) VALUES ('uploadthing', $1, $2, 2048, 'application/pdf', $3, $4) RETURNING id",
    [`key-${crypto.randomUUID()}`, name, engineer, projectId]
  )

  return fileReference(rows[0]!.id)
}

async function save(values: JsonObject) {
  return saveDraft({
    ctx: { database, actor: draftsman },
    input: {
      projectId,
      toolId: "D6.9",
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

async function titlesFor(person: string) {
  return (await listNotifications(database, person)).map((each) => each.title)
}

let d68Id: string | undefined

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  projectId = await addProject()
  draftsman = await addPerson("Ama Owusu", ["LD"])
  engineer = await addPerson("Kelvin Boateng", ["AE"])
  head = await addPerson("Yaw Mensah", ["HE"])
  d68Id = await unblocked()

  // The AE signed and submitted D6.8.
  await database.pool.query(
    "UPDATE tool_records SET submitted_by = $1 WHERE id = $2",
    [engineer, d68Id]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D6.9 revision QA sign-off", () => {
  it("opens in round 1 once D6.8 locks, in the Client feedback folder, never on Tier 3", async () => {
    const open = async () =>
      (await availableTools(database, projectId)).filter(
        (each) => each.toolId === "D6.9"
      )

    projectId = await addProject()
    await unblocked(false)

    expect(await open()).toEqual([])

    await addRecord("D6.8")

    expect(await open()).toEqual([{ toolId: "D6.9", cycle: 1 }])
    expect(wb06.tools.find((rule) => rule.tool === "D6.9")?.folder).toBe(
      "client-feedback"
    )

    projectId = await addProject("Tier_3")
    await unblocked()

    expect(await open()).toEqual([])
  })

  it("lets the LD write it; the client, PM, LE, AE, HE and CR read it; nobody else sees it", async () => {
    expect(await can(database, draftsman, projectId, "D6.9", "write")).toBe(
      true
    )

    for (const role of ["Client", "PM", "LE", "AE", "HE", "CR"] as const) {
      const reader = await addPerson(`Reader ${role}`, [role])

      expect(await can(database, reader, projectId, "D6.9", "read")).toBe(true)
      expect(await can(database, reader, projectId, "D6.9", "write")).toBe(
        false
      )
    }

    const outsider = await addPerson("Reader FO", ["FO"])

    expect(await can(database, outsider, projectId, "D6.9", "read")).toBe(false)
  })

  it("fills 1.0 with the project's HE, the start day and the project", async () => {
    expect(
      await revisionQaValues(
        database,
        projectId,
        null,
        new Date("2027-02-01T10:00:00Z")
      )
    ).toEqual({
      reviewingOfficer: "Yaw Mensah",
      reviewDate: "2027-02-01",
      projectName: "Meat Slicer",
    })
  })

  it("starts on the sheet's four checks and previews the round's D6.8", () => {
    const checklist = d69.fields.find((field) => field.key === "checklist")
    const preview = d69.fields.find((field) => field.key === "referenceTdp")

    expect(checklist?.type === "table" && checklist.fixedRows).toEqual(
      revisionChecks
    )
    expect(preview?.type === "pdfPreview" && preview.source).toEqual({
      tool: "D6.8",
    })
  })

  it("refuses a Fail with no comment", async () => {
    const record = await save({
      checklist: checks([1], true),
      readyForLock: NO,
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: draftsman },
          input: { recordId: record.id },
        })
      )
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "checklist" })])
    )
  })

  it("refuses Yes with a Fail, and No with every check Pass", async () => {
    const yes = await save({ checklist: checks([0]), readyForLock: YES })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: draftsman },
          input: { recordId: yes.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        message: "Answer Yes only when every check is Pass",
      }),
    ])

    const no = await saveDraft({
      ctx: { database, actor: draftsman },
      input: {
        projectId,
        toolId: "D6.9",
        cycle: 1,
        values: { checklist: checks(), readyForLock: NO },
        expectedUpdatedAt: (
          await getRecord({
            ctx: { database, actor: draftsman },
            input: { recordId: yes.id },
          })
        ).updatedAt,
      },
    })

    expect(
      await refusal(
        submitRecord({
          ctx: { database, actor: draftsman },
          input: { recordId: no.id },
        })
      )
    ).toEqual([
      expect.objectContaining({
        message: "Answer No only when a check is Fail",
      }),
    ])
  })

  it("sends D6.8 back to the AE on submit with a Fail, then reopens once D6.8 is signed again", async () => {
    const record = await save({ checklist: checks([1]), readyForLock: NO })

    const locked = await submitRecord({
      ctx: { database, actor: draftsman },
      input: { recordId: record.id },
    })

    const back = await getRecord({
      ctx: { database, actor: engineer },
      input: { recordId: d68Id! },
    })

    expect(locked.state).toBe("locked")
    expect(back.state).toBe("draft")
    expect(await sentBackReason(database, back)).toBe(
      "D6.9 sent it back: No. 2.2: Hinge bracket clashes with the lid"
    )
    expect(await titlesFor(engineer)).toContain("D6.8 was sent back to you")
    expect((await titlesFor(head)).some((title) => /approv/i.test(title))).toBe(
      false
    )

    await updateRecord({
      ctx: { database, actor: engineer },
      input: {
        recordId: d68Id!,
        payload: {
          newVersion: "v2.0",
          files: await Promise.all(
            revisedFiles.map(async (description, index) => ({
              description,
              format: "PDF",
              file: await addFile(`file-${index + 1}.pdf`),
              version: "v2.0",
            }))
          ),
          archived: YES,
          readyForQa: YES,
        },
      },
    })
    await signField({
      ctx: { database, actor: engineer },
      input: { recordId: d68Id!, fieldKey: "aeSignature" },
    })
    await submitRecord({
      ctx: { database, actor: engineer },
      input: { recordId: d68Id! },
    })

    const again = await getRecord({
      ctx: { database, actor: draftsman },
      input: { recordId: record.id },
    })

    expect(again.state).toBe("draft")
    expect(await titlesFor(draftsman)).toContain("D6.9 is open again")
  })

  it("goes to the HE with every check Pass and Yes; the HE's signature locks it", async () => {
    const record = await save({ checklist: checks(), readyForLock: YES })

    const submitted = await submitRecord({
      ctx: { database, actor: draftsman },
      input: { recordId: record.id },
    })

    expect(submitted.state).toBe("submitted")
    expect(
      (
        await getRecord({
          ctx: { database, actor: engineer },
          input: { recordId: d68Id! },
        })
      ).state
    ).toBe("locked")

    const lead = await addPerson("Kofi Lead", ["LE"])

    await expect(
      signField({
        ctx: { database, actor: lead },
        input: { recordId: record.id, fieldKey: "heSignature" },
      })
    ).rejects.toThrow()

    const signed = await signField({
      ctx: { database, actor: head },
      input: { recordId: record.id, fieldKey: "heSignature" },
    })

    expect(signed.state).toBe("locked")

    const values = await revisionQaValues(database, projectId, {
      id: signed.id,
      state: "locked",
      payload: signed.payload,
    })

    expect(values.reviewingOfficer).toBe("Yaw Mensah")
    expect(values.signedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("prints the checklist with Pass and Fail toned, the answer and the HE's signature", async () => {
    const record = await save({ checklist: checks(), readyForLock: YES })

    await submitRecord({
      ctx: { database, actor: draftsman },
      input: { recordId: record.id },
    })
    await signField({
      ctx: { database, actor: head },
      input: { recordId: record.id, fieldKey: "heSignature" },
    })

    const sections = sectionsOf(
      d69,
      (
        await getRecord({
          ctx: { database, actor: head },
          input: { recordId: record.id },
        })
      ).payload
    )

    const table = sections.find((section) => section.kind === "table")

    expect(sections.map((section) => section.title)).toEqual(
      expect.arrayContaining([
        "1.0 QA metadata",
        "2.0 Quality & compliance checklist",
        "3.0 Final authorization for client transmittal",
      ])
    )
    expect(table?.kind === "table" && table.tones?.[2]).toEqual({
      Pass: "good",
      Fail: "bad",
    })

    const pdf = JSON.stringify(
      (await recordContent(database, head, record.id)).content
    )

    expect(pdf).toContain("Head of Engineering Signature")
    expect(pdf).toContain("Yaw Mensah")
  })
})
