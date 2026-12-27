import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { files, personProjectRoles } from "@/db/schema"
import {
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SOURCE_LOG,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import type { Workbook } from "@/db/workbook-list"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "@/scripts/db/seed-investigation"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"

// Each test starts from an approved phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const rowsOf = z.array(z.record(z.string(), z.json()))

type Rows = z.output<typeof rowsOf>

const view = () => world.view(team, team.kwaku, "04B")

const missing = async () => (await view()).screens.map(({ wrong }) => wrong)

const problemOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!.problem

const change = (
  toolId: string,
  table: string,
  edit: (rows: Rows) => JsonObject[]
) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: edit(rowsOf.parse(payload[table])),
  }))

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  change(toolId, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

async function shown(toolId: string, version?: string, actor = team.kwaku) {
  const screen = await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  })

  return screen!
}

async function picksOf(column: string) {
  const { tool } = await shown(INVESTIGATION_PLAN)
  const field = tool.fields.find(({ key }) => key === "objectives")

  const picked =
    field?.type === "table"
      ? field.columns.find(({ key }) => key === column)
      : undefined

  return picked?.type === "select" ? picked.options : []
}

const signers = {
  "04A": ["PL", "DE", "AN"],
  "04B": ["DE", "AN", "TE"],
} as const

async function submitPhase(
  made: Team,
  workbook: keyof typeof signers,
  minutes: number
) {
  await world.tickAll(made, made.kwaku, workbook satisfies Workbook)

  const holds = { PL: made.kwaku, DE: made.esi, AN: made.abena, TE: made.kwaku }

  for (const role of signers[workbook]) {
    await world.sign(made, holds[role], role, { workbook })
  }

  await world.submit(made, made.kwaku, at(minutes), workbook)
}

async function approvePhase(
  made: Team,
  workbook: keyof typeof signers,
  minutes: number
) {
  await submitPhase(made, workbook, minutes)
  await world.approve(made, made.lecturer, { workbook, now: at(minutes + 1) })
}

// A research project whose first phase is approved, with the three screens filled in.
const started = world.once(async (): Promise<Team> => {
  const who = await world.setUp()

  await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

  const id = await world.start(who.kwaku, who.workspace, {
    title: "Field study",
    output: "research",
    researchFirst: "",
  })

  await world.join(id, who.kwaku, who.esi, ["DE"])
  await world.join(id, who.kwaku, who.abena, ["AN"])
  await database
    .insert(personProjectRoles)
    .values({ projectId: id, personId: who.kwaku, role: "TE" })
  await world.makeReady(id, who.kwaku, who.lecturer)

  const made = { ...who, id }

  const [file] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: "research-context--test.png",
      name: "research-context.png",
      size: 1000,
      contentType: "image/png",
      uploadedBy: who.kwaku,
      projectId: id,
    })
    .returning({ id: files.id })

  const picture = `file:${file!.id}`

  for (const [toolId, values] of [
    [PROBLEM_FILTER, sampleProblems],
    [
      STAKEHOLDER_CONTEXT,
      { ...sampleContext, contextDiagram: { scene: picture, image: picture } },
    ],
    [RESEARCH_AIMS, sampleInquiry],
    [RESEARCH_BRIEF, sampleClarifications],
  ] as const) {
    await world.save(made, made.kwaku, toolId, values)
  }

  await approvePhase(made, "04A", 0)

  for (const [toolId, values] of [
    [INVESTIGATION_PLAN, samplePlan],
    [SOURCE_LOG, sampleSources],
    [INSTRUMENT_LOG, sampleInstruments],
  ] as const) {
    await world.save(made, made.kwaku, toolId, values)
  }

  return made
})

beforeEach(async () => {
  team = await started()
})

afterAll(async () => {
  await database.pool.end()
})

describe("the field investigation while it is open", () => {
  it("has its three screens in order, with nothing missing and every check passed", async () => {
    const { state, screens, checks } = await view()

    expect(state).toBe("open")
    expect(screens).toMatchObject([
      { toolId: INVESTIGATION_PLAN, wrong: 0 },
      { toolId: SOURCE_LOG, wrong: 0 },
      { toolId: INSTRUMENT_LOG, wrong: 0 },
    ])
    expect(checks.map(({ problem }) => problem)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it("offers the questions and gaps of the first phase, and the instruments that have a name", async () => {
    await change(INSTRUMENT_LOG, "instruments", (rows) => [
      ...rows,
      { certificate: "CAL-NEW" },
    ])

    const answers = await picksOf("answers")

    expect(answers.map((option) => option.split(":")[0])).toEqual([
      "RQ-01",
      "RQ-02",
      "RQ-03",
      "RQ-04",
      "RQ-05",
      "GAP-01",
      "GAP-02",
      "GAP-03",
      "GAP-04",
    ])
    expect(answers[0]).toMatch(/^RQ-01: How does air velocity/)
    expect(answers[5]).toMatch(/^GAP-01: Thin-layer/)
    expect(await picksOf("instruments")).toEqual([
      "INS-01: Type-K Thermocouple Array + 4-Ch Logger",
      "INS-02: Hot-Wire Digital Anemometer (0–30 m/s)",
      "INS-03: Halogen Moisture Analyzer (±0.05%)",
      "INS-04: Oxygen Bomb Calorimeter (Lab Standard)",
      "INS-05: Silicon Pyranometer (0–1500 W/m2)",
    ])
  })

  it("counts the picks of a removed instrument as wrong answers, and keeps the other IDs", async () => {
    await change(INSTRUMENT_LOG, "instruments", (rows) =>
      rows.filter(({ id }) => id !== "INS-02")
    )

    expect(await missing()).toEqual([2, 0, 0])

    const { tool, values, around } = await shown(INVESTIGATION_PLAN)

    expect(
      typedProblems(INVESTIGATION_PLAN, values, tool, around).map(
        ({ row, message }) => [row, message]
      )
    ).toEqual([
      [1, "INS-02 is not one of the options"],
      [4, "INS-02 is not one of the options"],
    ])
    expect(
      rowsOf
        .parse((await shown(INSTRUMENT_LOG)).values.instruments)
        .map(({ id }) => id)
    ).toEqual(["INS-01", "INS-03", "INS-04", "INS-05"])
  })

  it("refuses a pick that is not in the first phase, though the check takes any", async () => {
    await setCell(INVESTIGATION_PLAN, "objectives", "INV-01", {
      answers: "RQ-09",
    })

    expect(await missing()).toEqual([1, 0, 0])
    expect(await problemOf("CHK-01")).toBeUndefined()
  })

  it.each([
    [
      "a protocol that is not cleared",
      INVESTIGATION_PLAN,
      "protocols",
      "PRT-02",
      { cleared: "No" },
      "CHK-01",
      "Not settled yet: PRT-02.",
    ],
    [
      "an expired instrument",
      INSTRUMENT_LOG,
      "instruments",
      "INS-03",
      { interval: 60 },
      "CHK-03",
      "Calibration expired: INS-03. Recalibrate it, or remove it.",
    ],
  ])(
    "saves %s, and cannot be submitted with it",
    async (_case, toolId, table, id, cell, check, says) => {
      await setCell(toolId, table, id, cell)

      expect(await problemOf(check)).toBe(says)
      await world.tickAll(team, team.kwaku, "04B")

      expect((await view()).isComplete).toBe(false)
      expect(
        await refused(world.submit(team, team.kwaku, at(5), "04B"))
      ).toBe("This phase cannot be submitted yet.")
      expect((await view()).state).toBe("open")
    }
  )

  it("follows the limit", async () => {
    await world.setLimit(team, "min_calibrated_instruments", "6")

    expect(await problemOf("CHK-03")).toBe("Only 5 of 6 instruments are valid.")
    expect(await missing()).toEqual([0, 0, 1])
  })

  it("is read by the supervisor, who cannot write, and by nobody outside", async () => {
    for (const toolId of [INVESTIGATION_PLAN, SOURCE_LOG, INSTRUMENT_LOG]) {
      const seen = await shown(toolId, undefined, team.lecturer)

      expect("screen" in seen && seen.screen.can.write).toBe(false)
      expect(await refused(shown(toolId, undefined, team.yaw))).toBe(
        "Page not found"
      )
    }
  })

  it("puts what the app works out in the PDF and the exported data", async () => {
    for (const [toolId, found] of [
      [INVESTIGATION_PLAN, ["Traced", "Cleared", "5 of 5", "4 of 4"]],
      [SOURCE_LOG, ["Accepted", "Excluded", "Resolved", "5 of 5"]],
      [INSTRUMENT_LOG, ["272", "236", "103", "215", "319", "VALID — DEPLOY"]],
    ] as const) {
      const { recordId } = await shown(toolId)

      const input = { recordId: recordId! }

      const data = JSON.stringify(
        await screenDataOf({ ctx: ctx(team.kwaku), input, now: NOW })
      )

      const { content } = await screenContent({
        ctx: ctx(team.kwaku),
        input,
        now: NOW,
      })

      const printed = JSON.stringify(content.sections)

      for (const value of found) {
        expect(data, `${toolId} data`).toContain(value)
        expect(printed, `${toolId} PDF`).toContain(value)
      }
    }
  })
})

describe("a change to the first phase", () => {
  it("marks the approved field investigation, whose version 1 still says Traced", async () => {
    await approvePhase(team, "04B", 10)
    await world.setLimit(team, "min_calibrated_instruments", "6")

    // An approved phase keeps its limits.
    expect(await problemOf("CHK-03")).toBeUndefined()

    await world.ask(team, team.kwaku, {
      workbook: "04A",
      screens: [RESEARCH_AIMS],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))
    await setCell(RESEARCH_AIMS, "questions", "RQ-01", {
      question: "How does air velocity change the drying time?",
    })
    await approvePhase(team, "04A", 22)

    expect((await view()).marks.open).toMatchObject([
      { usedIn: [{ toolId: INVESTIGATION_PLAN }] },
    ])

    await world.answerMark(team, team.kwaku, { now: at(29) })

    // The plan answers another question from its second version on.
    await world.setLimit(team, "min_calibrated_instruments", "4")
    await world.ask(team, team.kwaku, {
      workbook: "04B",
      screens: [INVESTIGATION_PLAN],
      now: at(30),
    })
    await world.reopen(team, team.lecturer, at(31))
    await setCell(INVESTIGATION_PLAN, "objectives", "INV-01", {
      answers: "RQ-02",
    })
    await approvePhase(team, "04B", 32)

    const first = await shown(INVESTIGATION_PLAN, "1")

    expect(first.worked).toMatchObject({ tracedObjectives: "5 of 5" })
    expect(rowsOf.parse(first.worked.objectives)[0]).toMatchObject({
      answers: "RQ-01, GAP-01",
      trace: "Traced",
    })
  })
})
