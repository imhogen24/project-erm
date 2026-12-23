import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject, Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { prepChecks } from "@/lib/qa-checklist"
import { surfaceChecks } from "@/lib/visual-inspection"
import { listNotifications } from "@imhogen/engine/notifications/notifications"
import { z } from "zod"

import { systemValuesOf } from "@/server/records/system-values"
import { sourceName } from "@/server/pdf/preview-source"
import { releasePreviewSources } from "@/server/quality/release"
import { getRecord } from "@imhogen/engine/records/get-record"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { signField } from "@imhogen/engine/records/sign-field"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

let projectId: string

let qa: string

let le: string

let he: string

let pm: string

async function addProject() {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, 'Tier_1') RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`]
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
    await database.pool.query(
      "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
      [rows[0]!.id, role]
    )
  }

  return rows[0]!.id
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

// The QA locks D9.1, which opens D9.2 with Run 1.
async function lockChecklist() {
  const draft = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.1",
      cycle: 1,
      values: {
        qaOfficer: "Kojo Asante",
        prepDate: "2027-07-05",
        unitLocation: "Testing Bay 2",
        leadEngineer: "Efua Mensah",
        checks: prepChecks.map((row) => ({ ...row, status: "Pass" })),
        latestRevisions: "Yes",
      },
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: draft.id, fieldKey: "qaSignature" },
  })
  await submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: draft.id },
  })
}

// D9.2's Run 1 locks with the weld spatter and the paint failing, which
// raises two NCRs.
async function lockFailedRun() {
  const run = await runOf("D9.2", 1)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.2",
      cycle: 1,
      values: {
        qaOfficer: "Kojo Asante",
        timeStarted: "09:30",
        inspectionDate: "2027-07-06",
        method: "Visual",
        checks: surfaceChecks.map((row, index) =>
          index === 1 || index === 2
            ? {
                ...row,
                result: "Fail",
                location: index === 1 ? "Hopper weld seam" : "Left side panel",
                severity: index === 1 ? "High" : "Low",
                action: index === 1 ? "Grind smooth" : "Respray",
              }
            : { ...row, result: "Pass", severity: "N/A" }
        ),
        passedVisual: "No",
        ncrIssued: "Yes",
      },
      expectedUpdatedAt: run.updatedAt,
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: saved.id, fieldKey: "qaSignature" },
  })
  await submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

async function runOf(toolId: string, cycle: number) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = $2 AND cycle = $3",
    [projectId, toolId, cycle]
  )

  return getRecord({
    ctx: { database, actor: qa },
    input: { recordId: rows[0]!.id },
  })
}

// The QA submits NCR `cycle` and the LE decides it, which locks it.
async function decideNcr(cycle: number, decision: string) {
  const submitted = await submitNcr(cycle, { severity: "MAJOR", redTag: "Yes" })

  return decide(submitted.id, {
    rootCause: "Spatter guard left off the torch",
    decision,
    routed: decision.startsWith("USE AS-IS") ? "No" : "Yes",
  })
}

// D9.2's Run 1 locks, every check Pass, which opens D9.3 with Run 1.
async function lockVisualRun() {
  const run = await runOf("D9.2", 1)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.2",
      cycle: 1,
      values: {
        qaOfficer: "Kojo Asante",
        timeStarted: "09:30",
        inspectionDate: "2027-07-06",
        method: "Visual",
        checks: surfaceChecks.map((row) => ({
          ...row,
          result: "Pass",
          severity: "N/A",
        })),
        passedVisual: "Yes",
        ncrIssued: "N/A",
      },
      expectedUpdatedAt: run.updatedAt,
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: saved.id, fieldKey: "qaSignature" },
  })
  await submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

// D9.3's Run 1 and D9.4's Run 1 locked as passed, as the LE approved them.
async function passLaterRuns() {
  await database.pool.query(
    "UPDATE tool_records SET state = 'locked' WHERE project_id = $1 AND tool_id = 'D9.3' AND cycle = 1",
    [projectId]
  )
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload) VALUES ($1, 'D9.4', 1, 'locked', '{\"run\": 1}')",
    [projectId]
  )
}

async function certificate() {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D9.7'",
    [projectId]
  )

  return rows[0]
    ? getRecord({
        ctx: { database, actor: qa },
        input: { recordId: rows[0].id },
      })
    : undefined
}

// The QA fills in the certificate with the 3.0 answers given, signs and
// submits it.
async function submitCertificate(ncrsRaised: string, allReworked: string) {
  const record = await certificate()

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.7",
      cycle: 1,
      values: {
        serialNumber: "IMHO-26-001",
        releaseDate: "2027-07-12",
        ncrsRaised,
        allReworked,
      },
      ...(record && { expectedUpdatedAt: record.updatedAt }),
    },
  })

  await signField({
    ctx: { database, actor: qa },
    input: { recordId: saved.id, fieldKey: "qaSignature" },
  })

  return submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

// The certificate's values as its page shows them.
const shown = async () => ({
  ...(await certificate())?.payload,
  ...(await systemValuesOf(
    database,
    projectId,
    "D9.7",
    (await certificate()) ?? null
  )),
})

const statuses = async () => {
  const values = await shown()

  return z
    .array(z.object({ status: z.string() }))
    .parse(values.compliance)
    .map((row) => row.status)
}

// The answers the form sends: everything but what the system fills.
const written = (payload: JsonObject) =>
  Object.fromEntries(
    Object.entries(payload).filter(
      ([key]) =>
        ![
          "ncrNumber",
          "failedRef",
          "failedCycle",
          "failedTool",
          "ncrCycle",
          "wsSignature",
          "failedLine",
        ].includes(key)
    )
  )

// The QA completes the NCR and submits it.
async function submitNcr(cycle: number, values: JsonObject) {
  const ncr = await runOf("D9.5", cycle)

  const saved = await saveDraft({
    ctx: { database, actor: qa },
    input: {
      projectId,
      toolId: "D9.5",
      cycle,
      values: { ...written(ncr.payload), ...values },
      expectedUpdatedAt: ncr.updatedAt,
    },
  })

  return submitRecord({
    ctx: { database, actor: qa },
    input: { recordId: saved.id },
  })
}

// The LE writes the root cause and decision, then signs.
async function decide(id: string, values: JsonObject) {
  const ncr = await getRecord({
    ctx: { database, actor: le },
    input: { recordId: id },
  })

  await saveDraft({
    ctx: { database, actor: le },
    input: {
      projectId,
      toolId: "D9.5",
      cycle: ncr.cycle,
      values: { ...written(ncr.payload), ...values },
      expectedUpdatedAt: ncr.updatedAt,
    },
  })

  return signField({
    ctx: { database, actor: le },
    input: { recordId: id, fieldKey: "leSignature" },
  })
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  projectId = await addProject()
  qa = await addPerson("Kojo Asante", ["QA"])
  le = await addPerson("Efua Mensah", ["LE"])
  he = await addPerson("Kwesi Appiah", ["HE"])
  pm = await addPerson("Ama Boateng", ["PM"])
  await addPerson("Kofi Tetteh", ["T"])
  await database.pool.query(
    "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, locked_at) VALUES ($1, 'D7.7', 1, 'locked', '{}', now()), ($1, 'D8.6', 1, 'locked', '{\"machineLocation\": \"Testing Bay 2\"}', now())",
    [projectId]
  )
})

afterAll(async () => {
  await database.pool.end()
})

describe("D9.7 Final QA Release Certificate", () => {
  it("shows a failed run waived by USE AS-IS as WAIVED, and QA, LE and HE sign it in turn into a lock", async () => {
    await lockChecklist()
    await lockFailedRun()
    await decideNcr(1, "USE AS-IS (Requires Client Waiver)")
    await decideNcr(2, "USE AS-IS (Requires Client Waiver)")
    await passLaterRuns()

    expect(await statuses()).toEqual(["WAIVED", "PASS", "PASS"])
    // Each row opens its latest run, named by it, and the NCRs their D9.5.
    expect(
      releasePreviewSources(await shown()).map(([key, source]) => [
        key,
        sourceName(source),
      ])
    ).toEqual([
      ["compliance.0.report", "D9.2 · Run 1"],
      ["compliance.1.report", "D9.3 · Run 1"],
      ["compliance.2.report", "D9.4 · Run 1"],
      ["ncrs.0.report", "D9.5 Non-Conformance Report"],
      ["ncrs.1.report", "D9.5 Non-Conformance Report"],
    ])

    const submitted = await submitCertificate("Yes", "Yes")

    expect(submitted.state).toBe("submitted")
    await expect(
      signField({
        ctx: { database, actor: he },
        input: { recordId: submitted.id, fieldKey: "heSignature" },
      })
    ).rejects.toThrow(
      "Head of Engineering Signature is signed after Lead Engineer Signature"
    )

    await signField({
      ctx: { database, actor: le },
      input: { recordId: submitted.id, fieldKey: "leSignature" },
    })

    const locked = await signField({
      ctx: { database, actor: he },
      input: { recordId: submitted.id, fieldKey: "heSignature" },
    })

    expect(locked.state).toBe("locked")

    // A later run doesn't change the certificate signed.
    await database.pool.query(
      "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload) VALUES ($1, 'D9.2', 2, 'draft', '{\"run\": 2}')",
      [projectId]
    )
    expect(await statuses()).toEqual(["WAIVED", "PASS", "PASS"])
    expect(
      releasePreviewSources(await shown()).map(([, source]) =>
        sourceName(source)
      )
    ).toContain("D9.2 · Run 1")
    expect(
      (await listNotifications(database, pm, { unreadOnly: true })).map(
        (each) => each.text
      )
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("The unit passed quality control"),
      ])
    )
  })

  it("refuses submit while an inspection is Open or an NCR is open, naming them, and while 3.0 does not match the records", async () => {
    await lockChecklist()
    await lockFailedRun()
    await decideNcr(1, "REWORK")
    await passLaterRuns()

    const year = String(new Date().getUTCFullYear() % 100).padStart(2, "0")

    expect(await statuses()).toEqual(["Open", "PASS", "PASS"])
    expect(await refusal(submitCertificate("No", "Yes"))).toEqual([
      {
        field: "compliance",
        message: "Not cleared yet: Visual & Surface Inspection Log",
      },
      {
        field: "ncrs",
        message: `NCRs still open: IMHO-NCR-${year}-001, IMHO-NCR-${year}-002`,
      },
      {
        field: "ncrsRaised",
        message: "NCRs were raised during testing: answer Yes",
      },
    ])
  })

  it("needs No and N/A in 3.0 when no NCR was raised", async () => {
    await lockChecklist()
    await lockVisualRun()
    await passLaterRuns()

    expect(await statuses()).toEqual(["PASS", "PASS", "PASS"])
    expect(await refusal(submitCertificate("Yes", "Yes"))).toEqual([
      {
        field: "ncrsRaised",
        message: "No NCRs were raised during testing: answer No",
      },
      { field: "allReworked", message: "No NCRs were raised: answer N/A" },
    ])
    expect((await submitCertificate("No", "N/A")).state).toBe("submitted")
  })
})
