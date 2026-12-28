import { addComment } from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"
import { assertSubmittable } from "@imhogen/engine/records/submit-checks"
import { columns } from "@imhogen/engine/records/record"
import { ValidationError } from "@imhogen/engine/records/validate"
import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  defenceFeedback,
  people,
  phaseMarks,
  projects,
  toolRecords,
  type ServiceTrack,
} from "@/db/schema"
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
  passingTagAnswers,
  TAGS_AGREE,
} from "@/lib/tag-parity"
import { chaptersOf } from "@/lib/thesis"
import {
  CONTROL_LIMITS,
  EQUIPMENT_SCHEDULE,
  PARAMS_AND_SAFETY,
  SITE_UTILITY_BALANCE,
  TAG_PARITY,
  UTILITY_INFRA_CIVIL,
  VAULT_LOCK,
} from "@/lib/tool-id"
import { passingVaultAnswers } from "@/lib/vault-lock"
import { withSamples } from "@/scripts/db/all-samples"
import {
  closingLines,
  IMPROVED_LINE_PROJECT,
  improvedLineLead,
  NEW_LINE_PROJECT,
  newLineLead,
} from "@/scripts/db/samples/rdp-452"
import { seed } from "@/scripts/db/seed-users"
import { screenDataOf } from "@/server/data/screen-data"
import { changeLimit } from "@/server/limits/change-limit"
import { screenContent } from "@/server/pdf/screen-pdf"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"

import { askForChange } from "./ask-change"
import { approveChange } from "./decide-change"
import { answerMark } from "./decide-mark"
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
  await seed(testDatabaseUrl(), withSamples([closingLines]))

  return {
    line: await projectOf(NEW_LINE_PROJECT, newLineLead.email),
    improved: await projectOf(IMPROVED_LINE_PROJECT, improvedLineLead.email),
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

const screen = async ({ id, leader }: Project, toolId: string = TAG_PARITY) =>
  (await readShownScreen({
    ctx: ctx(leader),
    input: { projectId: id, toolId },
  }))!

const auditIn = (values: JsonObject, id: string) =>
  tableOf(values, "audits").find((row) => row.id === id)!

const audit = async (project: Project, id: string) =>
  auditIn((await screen(project)).worked, id)

const recordOf = async ({ id }: Project, toolId: string = TAG_PARITY) =>
  (
    await database
      .select(columns)
      .from(toolRecords)
      .where(and(eq(toolRecords.projectId, id), eq(toolRecords.toolId, toolId)))
  )[0]

const save = async (
  project: Project,
  values: JsonObject,
  toolId: string = TAG_PARITY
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
  passingTagAnswers(
    await approvedWorkForLastPhase(database, { id, serviceTrack: track })
  )

const withAudit = (values: JsonObject, id: string, cells: JsonObject) => ({
  audits: tableOf(values, "audits").map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const lastPhase = ({ id, leader }: Project) =>
  readPhase({ ctx: ctx(leader), input: { projectId: id, workbook: "03H" } })

const wrongOn = async (project: Project) =>
  (await lastPhase(project)).screens.find(
    ({ toolId }) => toolId === TAG_PARITY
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
    await signPhase({
      ctx: ctx(leader),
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
      reason: "Another machine",
      screens,
      affectedIds: "EQ-09",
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

describe("P8.1 of a new line", () => {
  it("shows what the sample says, and passes once every open point is named", async () => {
    const { line } = made
    const shown = await screen(line)

    expect(tableOf(shown.worked, "phases").map(({ status }) => status)).toEqual(
      [NOT_NEEDED, NOT_NEEDED, ...Array.from({ length: 5 }, () => VERIFIED)]
    )
    expect(tableOf(shown.worked, "audits").map(({ result }) => result)).toEqual(
      [PASS, PASS, PASS, PASS, PENDING]
    )

    const five = "HAZ-06, P-101, V-101, V-302 and PSV-301 are right."

    await save(
      line,
      withAudit(shown.values, "QA-05", { check: PASS, explanation: five })
    )
    expect(await wrongOn(line)).toBe(1)
    expect(await checksOf(line)).toEqual([
      { id: "G-8.1", found: "5 of 5", problem: undefined },
      { id: "G-8.2", found: "4 of 5", problem: "Not passed: QA-05." },
    ])

    await save(
      line,
      withAudit(shown.values, "QA-05", {
        check: PASS,
        explanation: `${five} CAL-01 is of the old line.`,
      })
    )
    expect((await screen(line)).worked.parity).toBe(TAGS_AGREE)
    expect(await wrongOn(line)).toBe(0)
    expect(await checksOf(line)).toEqual([
      { id: "G-8.1", found: "5 of 5", problem: undefined },
      { id: "G-8.2", found: "5 of 5", problem: undefined },
    ])
  })

  it("lets the supervisor read and comment on an audit, and is not there for staff", async () => {
    const { line, supervisor, ops } = made
    const input = { projectId: line.id, toolId: TAG_PARITY }
    const seen = await readShownScreen({ ctx: ctx(supervisor), input })

    expect(seen).toMatchObject({ screen: { can: { write: false } } })
    await expect(
      saveScreen({
        ctx: ctx(supervisor),
        input: { ...input, values: await passing(line) },
      })
    ).rejects.toThrow()

    const comment = await addComment({
      ctx: ctx(supervisor),
      input: {
        recordId: seen!.recordId!,
        body: "Is EQ-08 really never measured?",
        row: { field: "audits", key: "QA-03" },
      },
    })

    expect(comment.id).toBeTruthy()
    await expect(
      readShownScreen({ ctx: ctx(ops), input })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})

describe("saving and submitting", () => {
  // Everything else the phase needs: the hours, every chapter complete and approved, and
  // no open feedback.
  async function writeThesis(project: Project) {
    const { id, track, leader } = project
    const { screens } = await lastPhase(project)
    const work = await approvedWorkForLastPhase(database, { id })

    await save(project, passingVaultAnswers(work), VAULT_LOCK)
    await database
      .update(defenceFeedback)
      .set({ closedAt: new Date(), closedBy: made.supervisor })
      .where(
        and(eq(defenceFeedback.projectId, id), isNull(defenceFeedback.closedAt))
      )

    const needed = chaptersOf("03H").filter(({ toolId }) =>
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

  // Whom the phase asks to sign.
  async function signersOf(project: Project) {
    const { signOffs } = await lastPhase(project)

    return (["PL", "DE", "AN", "CA", "TE"] as const).filter((role) =>
      signOffs.some(({ key }) => key === role)
    )
  }

  it.each(["line", "improved"] as const)(
    "keeps what is typed in the rows that are needed, and submits it (%s)",
    async (which) => {
      const project = made[which]
      const values = await passing(project)

      await save(project, values)

      const saved = (await screen(project)).values

      for (const { row, needs } of AUDITS) {
        const isNeeded = which === "line" || needs.includes("03G")
        const kept = auditIn(saved, row.id)
        const sent = auditIn(values, row.id)

        expect([row.id, kept.check]).toEqual([
          row.id,
          isNeeded ? PASS : undefined,
        ])
        expect(kept.explanation ?? "").toBe(sent.explanation ?? "")
      }

      expect(await refusedCells(project)).toEqual([])
      await writeThesis(project)
      await handIn(project, "03H", await signersOf(project), {
        isApproved: false,
      })

      const record = await recordOf(project)

      expect(record!.state).toBe("submitted")
      expect(auditIn(record!.payload, "QA-05")).toMatchObject({ check: PASS })
      expect((await screen(project)).worked.parity).toBe(TAGS_AGREE)
    }
  )

  it("refuses an empty check in every row that is needed, and in no other", async () => {
    for (const [project, rows] of [
      [made.line, [0, 1, 2, 3, 4]],
      [made.improved, [4]],
    ] as const) {
      await save(project, { audits: AUDITS.map(({ row }) => ({ ...row })) })

      expect(await refusedCells(project)).toEqual(
        rows.map((row) => `${row} check`)
      )
      expect(await wrongOn(project)).toBe(rows.length)
    }
  })

  it("stores nothing that is sent for a row that is not needed, on the first save and later", async () => {
    const { improved } = made

    // The first save makes the record, the second changes it.
    for (const note of ["Sent all the same", "Sent again"]) {
      const everything = {
        audits: AUDITS.map(({ row }) => ({
          ...row,
          check: FAIL,
          explanation: note,
        })),
      }

      await save(improved, everything)

      const { payload } = (await recordOf(improved))!

      for (const id of ["QA-01", "QA-02", "QA-03", "QA-04"]) {
        expect(auditIn(payload, id)).not.toHaveProperty("check")
        expect(auditIn(payload, id)).not.toHaveProperty("explanation")
      }

      expect(auditIn(payload, "QA-05")).toMatchObject({
        check: FAIL,
        explanation: note,
      })
    }
  })

  it("empties such a row at submission too, when a record still holds something there", async () => {
    const { improved } = made
    const values = await passing(improved)

    await save(improved, values)
    await database
      .update(toolRecords)
      .set({ payload: withAudit(values, "QA-01", { check: PASS }) })
      .where(eq(toolRecords.id, (await recordOf(improved))!.id))

    expect(auditIn((await screen(improved)).values, "QA-01").check).toBe(
      undefined
    )
    await writeThesis(improved)
    await handIn(improved, "03H", await signersOf(improved), {
      isApproved: false,
    })
    expect(
      auditIn((await recordOf(improved))!.payload, "QA-01")
    ).not.toHaveProperty("check")
  })

  it("takes no word of a request about Needed? or a result", async () => {
    for (const [project, id] of [
      [made.improved, "QA-01"],
      [made.line, "QA-05"],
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
    const { improved } = made

    await save(improved, await passing(improved))

    const { sections, data } = await both(improved)
    const table = sections.find(({ title }) => title === "Tag parity audit")
    const first = table?.kind === "table" ? table.rows[0] : undefined

    expect(first!.slice(5)).toEqual([
      NOT_NEEDED,
      "-",
      "-",
      "-",
      "-",
      NOT_NEEDED,
    ])
    expect(auditIn(data.payload, "QA-01").check ?? null).toBeNull()
    // The export has the rows by their place.
    expect(tableOf(data.worked_out, "audits")[0]).toMatchObject({
      needed: NOT_NEEDED,
      result: NOT_NEEDED,
    })
    expect(data.worked_out).toMatchObject({ auditsPassed: "1 of 1" })
  })

  it("never hold a draft of an earlier phase, nor do the screen and its checks", async () => {
    const { line } = made

    await reopen(line, "03E", [CONTROL_LIMITS])
    await edit(line, CONTROL_LIMITS, "variables", (rows) =>
      rows.map((row) =>
        row.id === "CTL-05" ? { ...row, highAlarm: 151 } : row
      )
    )

    expect(tableOf((await screen(line)).worked, "phases")[4]).toMatchObject({
      version: "1",
      status: BEING_CHANGED,
    })
    expect(await audit(line, "QA-05")).toMatchObject({ brokenLinks: NONE })
    expect(await checksOf(line)).toEqual([
      { id: "G-8.1", found: "4 of 5", problem: "Not verified: P5." },
      { id: "G-8.2", found: "4 of 5", problem: "Not passed: QA-05." },
    ])

    const { sections, data } = await both(line)

    expect(JSON.stringify(sections)).toContain(BEING_CHANGED)
    expect(JSON.stringify([sections, data])).not.toContain("Changed since")
  })
})

describe("a change to an earlier phase", () => {
  it("shows the old version while P4 is open, then names all that still points at a removed machine", async () => {
    const { line } = made

    await reopen(line, "03D", [EQUIPMENT_SCHEDULE])
    // Another machine does the work of EQ-09, so P4 stays right by itself.
    await edit(line, EQUIPMENT_SCHEDULE, "equipment", (rows) => {
      const old = Object.entries(rows.find(({ id }) => id === "EQ-09")!)

      return [
        ...rows.filter(({ id }) => id !== "EQ-09"),
        // Without its ID, so the save gives it a new one.
        Object.fromEntries(old.filter(([key]) => key !== "id")),
      ]
    })
    await edit(line, SITE_UTILITY_BALANCE, "equipmentDemand", (rows) =>
      rows.map((row) =>
        row.id === "EQ-11"
          ? { ...row, loadFactor: 0.85, water: 0, air: 18, thermal: 0 }
          : row
      )
    )
    await edit(line, UTILITY_INFRA_CIVIL, "civilTies", (rows) =>
      rows.map((row) => ({
        ...row,
        equipment: String(row.equipment).replace("EQ-09", "EQ-11"),
      }))
    )

    const whileOpen = await screen(line)

    expect(tableOf(whileOpen.worked, "phases")[3]).toMatchObject({
      version: "1",
      status: BEING_CHANGED,
    })
    expect(
      tableOf(whileOpen.worked, "audits").map(({ brokenLinks }) => brokenLinks)
    ).toEqual([NONE, NONE, NONE, NONE, NONE])

    await handIn(line, "03D", ["PL", "DE", "AN"])

    expect(
      (await openMarksOf(database, line.id)).some(
        ({ workbook, changedIn }) => workbook === "03H" && changedIn === "03D"
      )
    ).toBe(true)

    for (const [id, says] of [
      ["QA-03", /Gone: EQ-09, named by CTL-07.*On no P&ID: EQ-11\./],
      ["QA-04", /Gone: EQ-09, named by HAZ-06/],
      ["QA-05", /Gone: EQ-09, named by SOP-04\./],
    ] as const) {
      const row = await audit(line, id)

      expect(row.brokenLinks).toMatch(says)
      expect(row.result).toBe(FAIL)
    }

    expect((await checksOf(line))[1]!.problem).toBe(
      "Not passed: QA-03, QA-04, QA-05."
    )
    // Pass on QA-03 and QA-04, with a broken link and an open point more.
    expect(await wrongOn(line)).toBeGreaterThanOrEqual(2)
  })

  it("says that a limit of P5 changed until P7 has taken it over", async () => {
    const { line } = made

    await reopen(line, "03E", [CONTROL_LIMITS])
    await edit(line, CONTROL_LIMITS, "variables", (rows) =>
      rows.map((row) =>
        row.id === "CTL-05" ? { ...row, highAlarm: 151 } : row
      )
    )
    await handIn(line, "03E", ["PL", "AN", "CA"])
    expect(await audit(line, "QA-05")).toMatchObject({
      brokenLinks: "Changed since: CTL-05.",
      result: FAIL,
    })

    await reopen(line, "03G", [PARAMS_AND_SAFETY])

    const marks = await database
      .select({ id: phaseMarks.id })
      .from(phaseMarks)
      .where(
        and(eq(phaseMarks.projectId, line.id), eq(phaseMarks.workbook, "03G"))
      )

    for (const { id } of marks) {
      await answerMark({
        ctx: ctx(line.leader),
        input: {
          projectId: line.id,
          markId: id,
          reason: "P7.2 takes it over.",
        },
      })
    }

    await handIn(line, "03G", ["PL", "DE", "TE"])
    expect(await audit(line, "QA-05")).toMatchObject({ brokenLinks: NONE })
  })

  it("changes no audit when only a limit of the project does", async () => {
    const { line } = made
    const before = tableOf((await screen(line)).worked, "audits")

    for (const [limit, value] of [
      ["site_power_supply", "20"],
      ["site_water_supply", "1"],
      ["simulation_error_limit", "0.1"],
      ["spare_plc_channels", "90"],
    ] as const) {
      await changeLimit({
        ctx: ctx(made.supervisor),
        input: { projectId: line.id, limit, value, reason: "Stricter now" },
      })
    }

    expect(tableOf((await screen(line)).worked, "audits")).toEqual(before)
    expect((await checksOf(line))[1]!.found).toBe("4 of 5")
  })
})
