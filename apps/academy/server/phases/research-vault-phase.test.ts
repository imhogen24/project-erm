import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"
import { idOfOption } from "@imhogen/engine/fields/multi-pick"
import { withOwnRows } from "@imhogen/engine/fields/own-rows"
import { columns } from "@imhogen/engine/records/record"
import { assertSubmittable } from "@imhogen/engine/records/submit-checks"
import { ValidationError } from "@imhogen/engine/records/validate"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { people, projects, toolRecords } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
  testDatabaseUrl,
} from "@/db/testing"
import { tableOf } from "@/lib/gate"
import { passingResearchVaultAnswers } from "@/lib/research-vault"
import {
  PROOF_AND_BOUNDARY,
  RESEARCH_PARITY,
  RESEARCH_VAULT,
  toolIdOf,
} from "@/lib/tool-id"
import { withSamples } from "@/scripts/db/all-samples"
import {
  CLOSING_PROJECT,
  closingLead,
  closingResearch,
  DISPROVED_PROJECT,
  disprovedLead,
} from "@/scripts/db/samples/rdp-457"
import { sampleProof } from "@/scripts/db/seed-proof"
import { seed } from "@/scripts/db/seed-users"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { thesisContent } from "@/server/pdf/thesis-pdf"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { readChapterReview } from "@/server/thesis/read-review"

import { readPhase } from "./read-phase"
import { saveScreen } from "./save-screen"
import { readShownScreen } from "./shown-screen"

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
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return { id: project!.id, leader: await personId(leader) }
}

// Made once by the seed, whose every step is the app's own.
const start = startOf(database, async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([closingResearch]))

  return {
    closing: await projectOf(CLOSING_PROJECT, closingLead.email),
    disproved: await projectOf(DISPROVED_PROJECT, disprovedLead.email),
    supervisor: await personId("supervisor.cl3@university.example"),
    ops: await personId("ops@imhogen.example"),
  }
})

type Project = { id: string; leader: string }

let made: Awaited<ReturnType<typeof start>>

beforeEach(async () => {
  made = await start()
})

afterAll(async () => {
  await database.pool.end()
})

const P7 = 6

const screen = async ({ id, leader }: Project) =>
  (await readShownScreen({
    ctx: ctx(leader),
    input: { projectId: id, toolId: RESEARCH_VAULT },
  }))!

const recordOf = async ({ id }: Project, toolId: string = RESEARCH_VAULT) =>
  (
    await database
      .select(columns)
      .from(toolRecords)
      .where(and(eq(toolRecords.projectId, id), eq(toolRecords.toolId, toolId)))
  )[0]

const save = async (
  project: Project,
  values: JsonObject,
  toolId: string = RESEARCH_VAULT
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

const passing = async ({ id }: Project) =>
  passingResearchVaultAnswers(await approvedWorkForLastPhase(database, { id }))

const lastPhase = ({ id, leader }: Project) =>
  readPhase({ ctx: ctx(leader), input: { projectId: id, workbook: "04H" } })

const checksOf = async (project: Project) =>
  (await lastPhase(project)).checks
    .slice(2, 4)
    .map(({ id, found, problem }) => ({ id, found, problem }))

// The saved answers as the form sends them, without what the server keeps for itself.
async function typedIn(project: Project, toolId: string = RESEARCH_VAULT) {
  const { payload } = (await recordOf(project, toolId))!

  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => !key.startsWith("last"))
  )
}

// The same with other cells in one row of a table. A cell on null is left out.
const changed = (
  payload: JsonObject,
  table: string,
  index: number,
  cells: JsonObject
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row, at) =>
    at === index
      ? Object.fromEntries(
          Object.entries({ ...row, ...cells }).filter(
            ([, value]) => value !== null
          )
        )
      : row
  ),
})

async function refusals(project: Project) {
  const record = await recordOf(project)

  try {
    await database.transaction((transaction) =>
      assertSubmittable(transaction, record!)
    )

    return []
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors.map(
        ({ field, row, column, message }) =>
          `${field} ${row} ${column}: ${message}`
      )
    }

    throw error
  }
}

// What a list of one of its tables offers, by ID, with the rows of its own screen.
async function offered(project: Project, table: string, column: string) {
  const { tool, worked } = await screen(project)
  const field = tool.fields.find(({ key }) => key === table)!
  const shown = withOwnRows(field, worked)

  const found =
    shown.type === "table"
      ? shown.columns.find(({ key }) => key === column)
      : undefined

  return found?.type === "select" ? found.options.map(idOfOption) : []
}

describe("the sample close to its final approval", () => {
  it("shows the hours of the sheet, the cost and what waits", async () => {
    const { worked } = await screen(made.closing)

    expect(worked).toMatchObject({
      estimatedHours: "125",
      actualHours: "128.5",
      varianceHours: "+3.5 h",
      variancePercent: "+2.8%",
    })
    expect(tableOf(worked, "limits")[2]).toMatchObject({
      id: "ACK-03",
      about: "SOL-01: GHS 245,000",
      confirmed: "Pending",
    })
    expect(await checksOf(made.closing)).toEqual([
      { id: "G-8.3", found: "2 of 3", problem: "Not confirmed: ACK-03." },
      { id: "G-8.4", found: "7 of 7", problem: undefined },
    ])
    expect(await refusals(made.closing)).toEqual([])
  })

  it("says Not complete: P6. and Open once its actual hours are gone", async () => {
    const { closing } = made

    await save(
      closing,
      changed(await typedIn(closing), "hours", 5, { actual: null })
    )

    expect((await checksOf(closing))[1]).toEqual({
      id: "G-8.4",
      found: "6 of 7",
      problem: "Not complete: P6.",
    })
    expect(
      tableOf((await screen(closing)).worked, "checklist")[4]
    ).toMatchObject({ id: "ARC-05", status: "Open" })
  })

  it("offers each handoff only where it belongs, and approved work to build on", async () => {
    const { closing } = made

    expect(await offered(closing, "designTargets", "for")).toEqual(["HND-01"])
    expect(await offered(closing, "lineBasis", "for")).toEqual(["HND-02"])

    const rows = await offered(closing, "handoffs", "buildsOn")

    for (const id of ["EVL-04", "DEM-01", "EXP-01", "GAP-F02"]) {
      expect(rows).toContain(id)
    }
  })

  it("counts a target of a removed handoff as wrong, takes the save and refuses the submission", async () => {
    const { closing } = made
    const payload = await typedIn(closing)

    await save(closing, {
      ...payload,
      handoffs: tableOf(payload, "handoffs").slice(1),
    })
    expect(await refusals(closing)).toEqual([
      "designTargets 0 for: HND-01 is not one of the options",
      "designTargets 1 for: HND-01 is not one of the options",
    ])
    // The IDs stay with their rows.
    expect(
      tableOf((await recordOf(closing))!.payload, "handoffs").map(
        ({ id }) => id
      )
    ).toEqual(["HND-02", "HND-03"])
  })

  it("saves a target without a unit, and does not submit it", async () => {
    const { closing } = made
    const payload = await typedIn(closing)

    await save(closing, changed(payload, "designTargets", 1, { unit: "" }))

    const found = await refusals(closing)

    expect(found).toHaveLength(1)
    expect(found[0]).toMatch(/^designTargets 1 unit/)
  })

  it("lets nobody change a cell the app works out", async () => {
    const { closing } = made
    const payload = await typedIn(closing)

    // It takes them as they are.
    await save(closing, payload)

    for (const values of [
      changed(payload, "limits", 2, { about: "SOL-09: GHS 1" }),
      changed(payload, "hours", 0, { variance: "0" }),
      changed(payload, "lineBasis", 0, { unit: "t/hr" }),
      { ...payload, checklist: [{ status: "Done" }] },
      { ...payload, actualHours: "1" },
    ]) {
      await expect(save(closing, values)).rejects.toThrow(ValidationError)
    }

    expect(await typedIn(closing)).toEqual(payload)
  })
})

describe("saving and submitting", () => {
  it.each(["closing", "disproved"] as const)(
    "keeps what is typed, and may be submitted (%s)",
    async (which) => {
      const project = made[which]
      const isNeeded = which === "closing"

      await save(project, await passing(project))

      const { values, worked } = await screen(project)
      const rows = tableOf(values, "hours")

      expect(rows.slice(0, P7).map(({ actual }) => actual)).toEqual(
        Array.from({ length: P7 }, () => 10)
      )
      expect(rows[P7]!.actual).toBe(isNeeded ? 10 : undefined)
      expect(worked.actualHours).toBe(isNeeded ? "70" : "60")
      expect(await refusals(project)).toEqual([])
      expect((await checksOf(project)).map(({ found }) => found)).toEqual([
        "3 of 3",
        isNeeded ? "7 of 7" : "6 of 6",
      ])
    }
  )

  it("stores nothing that is sent for a skipped phase, on the first save and later", async () => {
    const { disproved } = made

    const sent = async (lesson: string) =>
      changed(await passing(disproved), "hours", P7, {
        lesson,
        improvement: "Sent",
        estimated: 5,
        actual: 6,
      })

    for (const lesson of ["Sent all the same", "Sent again"]) {
      await save(disproved, await sent(lesson))

      const kept = tableOf((await recordOf(disproved))!.payload, "hours")[P7]!

      expect(Object.keys(kept)).toEqual(["phase"])
    }

    expect(
      tableOf((await screen(disproved)).worked, "hours")[P7]
    ).toMatchObject({ needed: "Not needed", variance: "-" })
  })

  it("asks for every typed cell of a needed row, and none of a skipped phase", async () => {
    const { disproved } = made

    await save(disproved, {
      hours: tableOf(await passing(disproved), "hours").map(({ phase }) => ({
        phase: phase!,
      })),
    })

    const cells = (await refusals(disproved)).filter((each) =>
      each.startsWith("hours")
    )

    expect(cells).toHaveLength(P7 * 4)
    expect(cells.some((each) => each.startsWith(`hours ${P7}`))).toBe(false)
  })

  it("neither offers nor takes work of a skipped phase, also when somebody had started it", async () => {
    const { disproved } = made

    // As if P7 had been open before the tests were done again.
    await database.insert(toolRecords).values({
      projectId: disproved.id,
      toolId: PROOF_AND_BOUNDARY,
      state: "draft",
      payload: {
        ...sampleProof,
        criteria: tableOf(sampleProof, "criteria").map((row, index) => ({
          ...row,
          id: `DEM-0${index + 1}`,
        })),
      },
    })

    const rows = await offered(disproved, "handoffs", "buildsOn")

    expect(rows).toContain("EXP-01")
    expect(rows.some((id) => /^(DEM|EVL)/.test(id))).toBe(false)

    const handoff = {
      name: "Cleaning guide",
      becomes: "Later work",
      scope: "How to clean the ducts",
      shown: "Tar settles in the bends",
      open: "How often",
      priority: "Low",
      owner: "TE",
    }

    await save(disproved, {
      ...(await passing(disproved)),
      handoffs: [{ ...handoff, buildsOn: "EXP-01, DEM-01" }],
    })
    expect(await refusals(disproved)).toEqual([
      "handoffs 0 buildsOn: DEM-01 is not one of the options",
    ])
  })
})

describe("who sees it", () => {
  it("lets the supervisor read it and type nothing, and is not there for staff", async () => {
    const { closing, supervisor, ops } = made
    const input = { projectId: closing.id, toolId: RESEARCH_VAULT }
    const shown = await readShownScreen({ ctx: ctx(supervisor), input })
    const { updatedAt } = (await recordOf(closing))!

    expect(shown?.worked.estimatedHours).toBe("125")
    await expect(
      saveScreen({
        ctx: ctx(supervisor),
        input: {
          ...input,
          values: await typedIn(closing),
          expectedUpdatedAt: updatedAt,
        },
      })
    ).rejects.toThrow()
    await expect(readShownScreen({ ctx: ctx(ops), input })).rejects.toThrow(
      "Page not found"
    )
  })
})

describe("the PDF and the export", () => {
  it("say the same as the page", async () => {
    const { closing } = made
    const input = { recordId: (await recordOf(closing))!.id }
    const by = { ctx: ctx(closing.leader), input }
    const { content } = await screenContent(by)

    const rowsOf = (title: string) => {
      const found = content.sections.find((each) => each.title === title)

      return found?.kind === "table" ? found.rows : []
    }

    expect(rowsOf("Closing checklist").map((row) => row.at(-1))).toEqual(
      tableOf((await screen(closing)).worked, "checklist").map(
        ({ status }) => status
      )
    )
    expect(rowsOf("Limits of this research")[2]!.at(-2)).toBe(
      "SOL-01: GHS 245,000"
    )
    expect(rowsOf("Hours and lessons learned")[1]!.slice(-2)).toEqual([
      "+1.5",
      "+10.7%",
    ])
    // The unit the app gives, and the one the team typed.
    expect(rowsOf("Design basis for a new line").map((row) => row[5])).toEqual([
      "kg/hr",
      "% WB",
      "% WB",
      "°C",
      "MJ/kg",
    ])

    const { data } = await screenDataOf(by)

    expect(data.worked_out).toMatchObject({
      estimatedHours: "125",
      actualHours: "128.5",
      varianceHours: "+3.5 h",
      variancePercent: "+2.8%",
    })
  })
})

describe("the title sheet of a research thesis", () => {
  const COVER = toolIdOf("04H", "CH-01")

  const sheetOf = async ({ id, leader }: Project) =>
    (await thesisContent({ ctx: ctx(leader), input: { projectId: id } }))
      .content.titleSheet!

  it("has the three limits, confirmed or not, and both pictures with their captions", async () => {
    const lines = [
      "This research shows whether the idea can work. It is not a detailed design with drawings and a parts list.",
      "The search for earlier inventions compares technical points only. It is not legal advice on patents.",
      "Costs are early estimates. Firm prices need a process design.",
    ]

    const sheet = await sheetOf(made.closing)

    expect(sheet.facts.at(-1)).toEqual({
      label: "Limits of this research",
      lines,
    })
    expect(sheet.pictures!.map((picture) => picture?.under)).toEqual([
      "Research",
      "Rig as built",
    ])

    // Nobody has opened P8.3 of the other one.
    const { facts, pictures } = await sheetOf(made.disproved)

    expect(facts.at(-1)!.lines).toEqual(lines)
    expect(pictures).toBeUndefined()
  })

  it("takes the approval of CH-01 back when the photo of the rig is added or changed", async () => {
    const { closing, supervisor } = made
    const { payload } = (await recordOf(closing, COVER))!

    const review = async () =>
      (await readChapterReview({
        ctx: ctx(supervisor),
        input: { projectId: closing.id, toolId: COVER },
      }))!.review

    expect(await review()).toBe("approved")
    await save(closing, { ...payload, secondPicture: payload.cover! }, COVER)
    expect(await review()).toBe("changed")
    // The same picture again is what was approved.
    await save(closing, payload, COVER)
    expect(await review()).toBe("approved")
  })
})

it("stands after P8.1 in the last phase", async () => {
  expect(
    (await lastPhase(made.closing)).screens
      .slice(0, 3)
      .map((each) => each.toolId)
  ).toEqual([RESEARCH_PARITY, RESEARCH_VAULT, toolIdOf("04H", "CH-01")])
})
