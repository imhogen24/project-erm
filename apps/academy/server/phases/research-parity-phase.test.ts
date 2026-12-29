import { addComment } from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"
import { assertSubmittable } from "@imhogen/engine/records/submit-checks"
import { columns } from "@imhogen/engine/records/record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { people, projects, toolRecords, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
  testDatabaseUrl,
} from "@/db/testing"
import { tableOf } from "@/lib/gate"
import {
  BEING_CHANGED,
  FAIL,
  NONE,
  PASS,
  PENDING,
  VERIFIED,
} from "@/lib/phase-audit"
import type { SigningRole } from "@/lib/phase-signers"
import {
  AUDITS,
  NOT_NEEDED,
  passingResearchAnswers,
  RESEARCH_AGREES,
  SKIPPED,
} from "@/lib/research-parity"
import { passingResearchVaultAnswers } from "@/lib/research-vault"
import { chaptersOf } from "@/lib/thesis"
import {
  DOE_PLAN,
  RESEARCH_AIMS,
  RESEARCH_PARITY,
  RESEARCH_VAULT,
} from "@/lib/tool-id"
import { withSamples } from "@/scripts/db/all-samples"
import {
  CLOSING_PROJECT,
  closingLead,
  closingMember,
  closingResearch,
  DISPROVED_PROJECT,
  DISPROVED_REASON,
  disprovedLead,
} from "@/scripts/db/samples/rdp-457"
import { seed } from "@/scripts/db/seed-users"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { closeFeedback } from "@/server/thesis/feedback"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"
import { readThesisReview } from "@/server/thesis/read-review"

import { askForChange } from "./ask-change"
import { approveChange } from "./decide-change"
import { approvePhase } from "./decide-phase"
import { openChangesOf } from "./read-changes"
import { openMarksOf } from "./read-marks"
import { readPhase } from "./read-phase"
import { saveScreen } from "./save-screen"
import { readShownScreen } from "./shown-screen"
import { signPhase, tickRelease } from "./sign-phase"
import { submitPhase } from "./submit-phase"
import { approveChapters } from "./testing-thesis"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const ctx = (actor: string) => ({
  database,
  actor,
  transport: createFakeTransport(),
})

const personId = async (email: string) =>
  (
    await database
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, email))
  )[0]!.id

const projectOf = async (requestId: string, leader: string) => {
  const [project] = await database
    .select({ id: projects.id, track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return { ...project!, leader: await personId(leader) }
}

// Made once by the seed, whose every step is the app's own.
const start = startOf(database, async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([closingResearch]))

  return {
    closing: await projectOf(CLOSING_PROJECT, closingLead.email),
    disproved: await projectOf(DISPROVED_PROJECT, disprovedLead.email),
    member: await personId(closingMember.email),
    supervisor: await personId("supervisor.cl3@university.example"),
    ops: await personId("ops@imhogen.example"),
  }
})

type Start = Awaited<ReturnType<typeof start>>

type Project = { id: string; track: ServiceTrack; leader: string }

let made: Start

beforeEach(async () => {
  made = await start()
})

afterAll(async () => {
  await database.pool.end()
})

const screen = async (
  { id, leader }: Project,
  toolId: string = RESEARCH_PARITY
) =>
  (await readShownScreen({
    ctx: ctx(leader),
    input: { projectId: id, toolId },
  }))!

const auditIn = (values: JsonObject, id: string) =>
  tableOf(values, "audits").find((row) => row.id === id)!

const audit = async (project: Project, id: string) =>
  auditIn((await screen(project)).worked, id)

const recordOf = async ({ id }: Project, toolId: string = RESEARCH_PARITY) =>
  (
    await database
      .select(columns)
      .from(toolRecords)
      .where(and(eq(toolRecords.projectId, id), eq(toolRecords.toolId, toolId)))
  )[0]

const save = async (
  project: Project,
  values: JsonObject,
  toolId: string = RESEARCH_PARITY
) =>
  saveScreen({
    ctx: ctx(project.leader),
    input: {
      projectId: project.id,
      toolId,
      values,
      expectedUpdatedAt: (await recordOf(project, toolId))?.updatedAt,
    },
  })

const passing = async ({ id, track }: Project) =>
  passingResearchAnswers(
    await approvedWorkForLastPhase(database, { id, serviceTrack: track })
  )

const withAudit = (values: JsonObject, id: string, cells: JsonObject) => ({
  audits: tableOf(values, "audits").map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const lastPhase = ({ id, leader }: Project) =>
  readPhase({ ctx: ctx(leader), input: { projectId: id, workbook: "04H" } })

const wrongOn = async (project: Project) =>
  (await lastPhase(project)).screens.find(
    ({ toolId }) => toolId === RESEARCH_PARITY
  )!.wrong

const checksOf = async (project: Project) =>
  (await lastPhase(project)).checks
    .slice(0, 2)
    .map(({ id, found, problem }) => ({ id, found, problem }))

async function refusedCells(project: Project) {
  const record = await recordOf(project)

  try {
    await database.transaction((transaction) =>
      assertSubmittable(transaction, record!)
    )

    return []
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors.map(({ row, column }) => `${row} ${column}`)
    }

    throw error
  }
}

// Signs, submits and approves a phase as it is.
async function handIn(
  { id: projectId, leader }: Project,
  workbook: Workbook,
  roles: readonly SigningRole[],
  { isApproved = true } = {}
) {
  const at = { projectId, workbook }
  const view = () => readPhase({ ctx: ctx(leader), input: at })

  for (const { id: item, isChecked } of (await view()).releases) {
    if (!isChecked) {
      await tickRelease({
        ctx: ctx(leader),
        input: { ...at, item, isChecked: true },
      })
    }
  }

  const { checks, screens, version } = await view()

  expect(checks.filter(({ problem }) => problem)).toEqual([])
  expect(screens.filter(({ wrong }) => wrong > 0)).toEqual([])

  for (const role of roles) {
    // Kojo holds TE on the first project.
    const signer =
      role === "TE" && projectId === made.closing.id ? made.member : leader

    await signPhase({
      ctx: ctx(signer),
      input: { ...at, role, version, comment: "" },
    })
  }

  await submitPhase({ ctx: ctx(leader), input: at })

  if (isApproved) {
    const { waitingId } = await readPhase({
      ctx: ctx(made.supervisor),
      input: at,
    })

    await approvePhase({
      ctx: ctx(made.supervisor),
      input: { ...at, submissionId: waitingId! },
    })
  }
}

async function reopen(
  { id: projectId, leader }: Project,
  workbook: Workbook,
  screens: string[]
) {
  await askForChange({
    ctx: ctx(leader),
    input: {
      projectId,
      workbook,
      reason: "Another question",
      screens,
      affectedIds: "RQ-02",
    },
  })

  const [request] = await openChangesOf(database, [projectId])

  await approveChange({
    ctx: ctx(made.supervisor),
    input: { projectId, requestId: request!.id },
  })
}

// Edits one table of a screen as its form sends it: without what the app works out.
async function edit(
  project: Project,
  toolId: string,
  table: string,
  change: (rows: JsonObject[]) => JsonObject[]
) {
  const { values, tool } = await screen(project, toolId)

  const typed = Object.fromEntries(
    tool.fields.flatMap((field) => {
      const value = values[field.key]

      if (
        value === undefined ||
        ("systemFilled" in field && field.systemFilled)
      ) {
        return []
      }

      return [[field.key, value]]
    })
  )

  await save(
    project,
    { ...typed, [table]: change(tableOf(values, table)) },
    toolId
  )
}

describe("P8.1 of the sample whose rig passed", () => {
  it("shows what the sample says, and passes once the last audit does", async () => {
    const { closing } = made
    const { values, worked } = await screen(closing)

    expect(tableOf(worked, "phases").map(({ status }) => status)).toEqual(
      Array.from({ length: 7 }, () => VERIFIED)
    )
    expect(worked).toMatchObject({
      phasesVerified: "7 of 7",
      phasesSkipped: "0",
      auditsPassed: "4 of 5",
    })
    expect(tableOf(worked, "audits").map(({ result }) => result)).toEqual([
      PASS,
      PASS,
      PASS,
      PASS,
      PENDING,
    ])
    expect(auditIn(worked, "QA-04").openPoints).toBe(
      "No rig criterion names: GAP-F04."
    )

    await save(
      closing,
      withAudit(values, "QA-04", { explanation: "It is for a large plant." })
    )
    expect((await audit(closing, "QA-04")).result).toBe(PENDING)
    expect(await wrongOn(closing)).toBe(1)

    await save(closing, withAudit(values, "QA-05", { check: PASS }))
    expect((await screen(closing)).worked.parity).toBe(RESEARCH_AGREES)
    expect(await wrongOn(closing)).toBe(0)
    expect(await checksOf(closing)).toEqual([
      { id: "G-8.1", found: "7 of 7", problem: undefined },
      { id: "G-8.2", found: "5 of 5", problem: undefined },
    ])
  })

  it("lets the supervisor read and comment on an audit, and is not there for staff", async () => {
    const { closing, supervisor, ops } = made
    const input = { projectId: closing.id, toolId: RESEARCH_PARITY }
    const seen = await readShownScreen({ ctx: ctx(supervisor), input })

    expect(seen).toMatchObject({ screen: { can: { write: false } } })
    await expect(
      saveScreen({
        ctx: ctx(supervisor),
        input: { ...input, values: await passing(closing) },
      })
    ).rejects.toThrow()

    const comment = await addComment({
      ctx: ctx(supervisor),
      input: {
        recordId: seen!.recordId!,
        body: "Who takes GAP-F04 over?",
        row: { field: "audits", key: "QA-04" },
      },
    })

    expect(comment.id).toBeTruthy()
    await expect(
      readShownScreen({ ctx: ctx(ops), input })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})

describe("P8.1 of the sample whose idea was disproved", () => {
  it("says why P7 was skipped, on the screen and on the page of P7", async () => {
    const { disproved } = made
    const { worked } = await screen(disproved)

    expect(tableOf(worked, "phases").slice(5)).toEqual([
      expect.objectContaining({
        version: "1",
        status: "Verified, thesis only",
        whySkipped: "-",
      }),
      expect.objectContaining({
        version: "-",
        status: SKIPPED,
        whySkipped: `P6: Tests disprove the idea. ${DISPROVED_REASON}`,
      }),
    ])
    expect(auditIn(worked, "QA-04")).toMatchObject({
      needed: NOT_NEEDED,
      result: NOT_NEEDED,
    })
    // The others start on Pending before anything is saved.
    expect(tableOf(worked, "audits").map(({ check }) => check)).toEqual([
      PENDING,
      PENDING,
      PENDING,
      undefined,
      PENDING,
    ])

    const { skippedBy } = await readPhase({
      ctx: ctx(disproved.leader),
      input: { projectId: disproved.id, workbook: "04G" },
    })

    expect(skippedBy).toMatchObject({
      phase: { number: 6 },
      result: "Tests disprove the idea",
      why: DISPROVED_REASON,
      by: "Dr. K. Mensah-Bonsu",
    })
  })
})

describe("saving and submitting", () => {
  // P8.3 and every chapter complete and approved, and no open feedback.
  async function writeThesis(project: Project) {
    const { id, track, leader } = project

    await save(
      project,
      passingResearchVaultAnswers(
        await approvedWorkForLastPhase(database, { id, serviceTrack: track })
      ),
      RESEARCH_VAULT
    )

    const { feedback } = await readThesisReview({
      ctx: ctx(made.supervisor),
      input: { projectId: id },
    })

    for (const { id: feedbackId, status } of feedback) {
      if (status !== "closed") {
        await closeFeedback({
          ctx: ctx(made.supervisor),
          input: { projectId: id, feedbackId },
        })
      }
    }

    const { screens } = await lastPhase(project)

    const needed = chaptersOf("04H").filter(({ toolId }) =>
      screens.some((each) => each.toolId === toolId)
    )

    for (const { toolId } of needed) {
      const offered = await offeredTo(database, id, toolId)

      await save(
        project,
        {
          sections: [
            {
              heading: "Summary",
              text: "It works.",
              ...(offered?.needsPart && { approved: offered.parts[0] }),
            },
          ],
        },
        toolId
      )
    }

    await approveChapters(database, {
      projectId: id,
      track,
      by: leader,
      at: new Date(),
    })
  }

  it.each(["closing", "disproved"] as const)(
    "keeps what is typed in the rows that are needed, and submits it (%s)",
    async (which) => {
      const project = made[which]
      const values = await passing(project)

      await save(project, values)

      const saved = (await screen(project)).values

      for (const { row } of AUDITS) {
        const isNeeded = which === "closing" || row.id !== "QA-04"
        const kept = auditIn(saved, row.id)

        expect([row.id, kept.check]).toEqual([
          row.id,
          isNeeded ? PASS : undefined,
        ])
        expect(kept.explanation ?? "").toBe(
          auditIn(values, row.id).explanation ?? ""
        )
      }

      expect(await refusedCells(project)).toEqual([])
      await writeThesis(project)
      await handIn(project, "04H", ["PL", "DE", "AN"], {
        isApproved: false,
      })

      const record = await recordOf(project)

      expect(record!.state).toBe("submitted")
      expect(auditIn(record!.payload, "QA-05")).toMatchObject({ check: PASS })
      expect((await screen(project)).worked.parity).toBe(RESEARCH_AGREES)
    }
  )

  it("refuses an empty check in every row that is needed, and in no other", async () => {
    for (const [project, rows] of [
      [made.closing, [0, 1, 2, 3, 4]],
      [made.disproved, [0, 1, 2, 4]],
    ] as const) {
      await save(project, { audits: AUDITS.map(({ row }) => ({ ...row })) })

      expect(await refusedCells(project)).toEqual(
        rows.map((row) => `${row} check`)
      )
      expect(await wrongOn(project)).toBe(rows.length)
    }
  })

  it("stores nothing that is sent for a row that is not needed, on the first save and later", async () => {
    const { disproved } = made

    for (const note of ["Sent all the same", "Sent again"]) {
      await save(disproved, {
        audits: AUDITS.map(({ row }) => ({
          ...row,
          check: FAIL,
          explanation: note,
        })),
      })

      const { payload } = (await recordOf(disproved))!

      expect(auditIn(payload, "QA-04")).not.toHaveProperty("check")
      expect(auditIn(payload, "QA-04")).not.toHaveProperty("explanation")
      expect(auditIn(payload, "QA-05")).toMatchObject({
        check: FAIL,
        explanation: note,
      })
    }
  })

  it("takes no word of a request about Needed? or a result", async () => {
    for (const [project, id] of [
      [made.disproved, "QA-04"],
      [made.closing, "QA-05"],
    ] as const) {
      const before = await audit(project, id)

      const sent = withAudit(await passing(project), id, {
        needed: before.needed === NOT_NEEDED ? "Yes" : NOT_NEEDED,
        result: PASS,
        check: PENDING,
      })

      // Refused or passed by, it changes nothing.
      await save(project, sent).catch(() => undefined)

      expect(await audit(project, id)).toMatchObject({
        needed: before.needed,
        result: before.result,
      })
      expect(
        auditIn((await recordOf(project))?.payload ?? {}, id) ?? {}
      ).not.toHaveProperty("needed")
    }
  })
})

describe("the PDF and the export", () => {
  const both = async (project: Project) => {
    const input = { recordId: (await recordOf(project))!.id }

    const [pdf, exported] = [
      await screenContent({ ctx: ctx(project.leader), input }),
      await screenDataOf({ ctx: ctx(project.leader), input }),
    ]

    return { sections: pdf.content.sections, data: exported.data }
  }

  it("say the same of a row that is not needed as the page", async () => {
    const { disproved } = made

    await save(disproved, await passing(disproved))

    const { sections, data } = await both(disproved)
    const table = sections.find(({ title }) => title === "Cross-phase audit")
    const row = table?.kind === "table" ? table.rows[3] : undefined

    expect(row!.slice(5)).toEqual([NOT_NEEDED, "-", "-", "-", "-", NOT_NEEDED])
    expect(auditIn(data.payload, "QA-04").check ?? null).toBeNull()
    expect(tableOf(data.worked_out, "audits")[3]).toMatchObject({
      needed: NOT_NEEDED,
      result: NOT_NEEDED,
    })
    expect(data.worked_out).toMatchObject({ auditsPassed: "4 of 4" })
  })

  it("never hold a draft of an earlier phase, nor do the screen and its checks", async () => {
    const { closing } = made

    await reopen(closing, "04F", [DOE_PLAN])
    await edit(closing, DOE_PLAN, "hypotheses", (rows) =>
      rows.map((row) => ({ ...row, upstream: "RQ-01" }))
    )

    const { worked } = await screen(closing)

    expect(tableOf(worked, "phases")[5]).toMatchObject({
      version: "1",
      status: BEING_CHANGED,
    })
    expect(auditIn(worked, "QA-03")).toMatchObject({
      brokenLinks: NONE,
      openPoints: NONE,
      result: PASS,
    })
    expect(await checksOf(closing)).toEqual([
      { id: "G-8.1", found: "6 of 7", problem: "Not verified: P6." },
      { id: "G-8.2", found: "4 of 5", problem: "Not passed: QA-05." },
    ])

    const { sections, data } = await both(closing)

    expect(JSON.stringify(sections)).toContain(BEING_CHANGED)
    expect(JSON.stringify([sections, data])).not.toContain(
      "No hypothesis names"
    )
  })
})

describe("a change to an earlier phase", () => {
  it("shows the old version while P1 is open, then names all that still points at a removed question", async () => {
    const { closing } = made

    await reopen(closing, "04A", [RESEARCH_AIMS])
    // Another question takes its place, so P1 stays right by itself.
    await edit(closing, RESEARCH_AIMS, "questions", (rows) => {
      const old = Object.entries(rows.find(({ id }) => id === "RQ-02")!)

      return [
        ...rows.filter(({ id }) => id !== "RQ-02"),
        // Without its ID, so the save gives it a new one.
        Object.fromEntries(old.filter(([key]) => key !== "id")),
      ]
    })

    const whileOpen = await screen(closing)

    expect(tableOf(whileOpen.worked, "phases")[0]).toMatchObject({
      version: "1",
      status: BEING_CHANGED,
    })
    expect(
      tableOf(whileOpen.worked, "audits").map(({ brokenLinks }) => brokenLinks)
    ).toEqual([NONE, NONE, NONE, NONE, NONE])

    await handIn(closing, "04A", ["PL", "DE", "AN"])

    expect(
      (await openMarksOf(database, closing.id)).some(
        ({ workbook, changedIn }) => workbook === "04H" && changedIn === "04A"
      )
    ).toBe(true)

    for (const [id, says] of [
      ["QA-01", /Gone: RQ-02, named by INV-/],
      ["QA-03", /Gone: RQ-02, named by EXP-/],
    ] as const) {
      const row = await audit(closing, id)

      expect(row.brokenLinks).toMatch(says)
      expect(row.result).toBe(FAIL)
    }

    expect((await checksOf(closing))[1]!.problem).toBe(
      "Not passed: QA-01, QA-03, QA-05."
    )
    expect(await wrongOn(closing)).toBeGreaterThanOrEqual(2)
  })
})
