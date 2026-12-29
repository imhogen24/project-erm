import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import { commercialCriteria, technicalCriteria } from "@/lib/capability"
import { capabilityValues } from "@/server/capability/capability"
import { sectionsOf } from "@imhogen/engine/pdf/record-document"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import {
  validateRecord,
  ValidationError,
} from "@imhogen/engine/records/validate"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { tools } from "@imhogen/engine/tools/registry"
import { loadUnorderedWorkflow } from "@/server/workflow/testing"

import { d110 } from "./d1-10"

const database = createTestDatabase()

tools.registerTool(d110)

loadUnorderedWorkflow({ wb01: ["D1.10"] })

let projectId: string

let le: string

let pm: string

const answered = (criteria: string[]) =>
  criteria.map((criterion) => ({
    criterion,
    status: "Yes",
    justification: "Checked",
  }))

const complete = {
  technicalCapability: answered(technicalCriteria),
  commercialAlignment: answered(commercialCriteria),
  overallCapabilityStatus: "Partially Capable",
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

async function addRecord(payload: JsonObject) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO tool_records (project_id, tool_id, state, payload) VALUES ($1, 'D1.10', 'draft', $2) RETURNING id",
    [projectId, payload]
  )

  return rows[0]!.id
}

beforeEach(async () => {
  await resetTestData(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Tema Foods Boiler Skid', 'T1-42', 'Tier_1') RETURNING id"
  )

  projectId = rows[0]!.id

  await database.pool.query(
    "INSERT INTO intake_submissions (request_id, service_track, project_id, submission) VALUES ('T1-42', 'Tier_1', $1, $2)",
    [
      projectId,
      {
        organization_name: "Tema Foods Ltd",
        project_title: "Packaged boiler skid",
      },
    ]
  )

  le = await addPerson("Kojo Antwi", ["LE"])
  pm = await addPerson("Ama Owusu", ["PM"])
})

afterAll(async () => {
  await database.pool.end()
})

describe("what the system fills in", () => {
  it("names the Lead Engineer, the client, the project and its request ID", async () => {
    expect(await capabilityValues(database, projectId, {})).toEqual({
      assessor: "Kojo Antwi",
      clientName: "Tema Foods Ltd",
      projectTitle: "Packaged boiler skid",
      requestId: "T1-42",
      assessmentDate: "",
    })
  })

  it("dates the assessment when the Lead Engineer signs", async () => {
    const values = await capabilityValues(database, projectId, {
      assessorSignature: {
        signedBy: le,
        signedAt: "2026-11-20T10:00:00.000Z",
      },
    })

    expect(values.assessmentDate).toBe("20 Nov 2026")
  })
})

describe("submitting and approving D1.10", () => {
  it("the LE signs and submits, and the PM's approval locks it", async () => {
    const id = await addRecord(complete)

    await signField({
      ctx: { database, actor: le },
      input: { recordId: id, fieldKey: "assessorSignature" },
    })
    await submitRecord({
      ctx: { database, actor: le },
      input: { recordId: id },
    })

    expect(
      (
        await approveRecord({
          ctx: { database, actor: pm },
          input: { recordId: id },
        })
      ).state
    ).toBe("locked")
  })

  it("needs every fixed criterion answered and the conclusion", async () => {
    const id = await addRecord({
      technicalCapability: technicalCriteria.map((criterion) => ({
        criterion,
      })),
    })

    await expect(
      submitRecord({ ctx: { database, actor: le }, input: { recordId: id } })
    ).rejects.toThrow(ValidationError)
  })

  it("only the Lead Engineer signs", async () => {
    const id = await addRecord(complete)

    await expect(
      signField({
        ctx: { database, actor: pm },
        input: { recordId: id, fieldKey: "assessorSignature" },
      })
    ).rejects.toThrow(PermissionDeniedError)
  })
})

describe("rows the LE adds", () => {
  const added = {
    criterion: "Import Duty on Parts",
    status: "Partial",
    justification: "The duty rate is not confirmed yet",
  }

  const withRow = (row: JsonObject) => ({
    ...complete,
    commercialAlignment: [...complete.commercialAlignment, row],
  })

  it("submits a commercial row under the five fixed ones", async () => {
    const id = await addRecord(withRow(added))

    await signField({
      ctx: { database, actor: le },
      input: { recordId: id, fieldKey: "assessorSignature" },
    })

    const submitted = await submitRecord({
      ctx: { database, actor: le },
      input: { recordId: id },
    })

    expect(submitted.payload.commercialAlignment).toEqual(
      withRow(added).commercialAlignment
    )
  })

  it.each(["criterion", "status", "justification"])(
    "refuses to submit a commercial row without its %s, and marks that cell",
    async (column) => {
      const rest = Object.fromEntries(
        Object.entries(added).filter(([key]) => key !== column)
      )

      const id = await addRecord(withRow(rest))

      await expect(
        submitRecord({ ctx: { database, actor: le }, input: { recordId: id } })
      ).rejects.toMatchObject({
        errors: expect.arrayContaining([
          {
            field: "commercialAlignment",
            row: 5,
            column,
            message: "Required",
          },
        ]),
      })
    }
  )

  it("keeps the fixed criteria, and takes no added technical row", () => {
    const save = (payload: JsonObject) =>
      validateRecord("D1.10", payload, { forSubmit: false }).ok

    expect(save(withRow({}))).toBe(true)
    expect(
      save({
        ...complete,
        commercialAlignment: complete.commercialAlignment.slice(1),
      })
    ).toBe(false)
    expect(
      save({
        ...complete,
        technicalCapability: [...complete.technicalCapability, added],
      })
    ).toBe(false)
  })

  it("prints the added row last, and the fixed names of an empty draft", () => {
    const commercial = (values: JsonObject) =>
      sectionsOf(d110, values).flatMap((section) =>
        section.kind === "table" &&
        section.rows.some(([name]) => name === commercialCriteria[0])
          ? [section.rows.map(([name]) => name)]
          : []
      )

    expect(commercial(withRow(added))).toEqual([
      [...commercialCriteria, added.criterion],
    ])
    expect(commercial({})).toEqual([commercialCriteria])
  })
})
