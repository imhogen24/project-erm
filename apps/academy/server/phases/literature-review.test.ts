import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { files } from "@/db/schema"
import {
  EVIDENCE_AND_PRIOR_ART,
  RESEARCH_AIMS,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleEvidence, sampleSynthesis } from "@/scripts/db/seed-evidence"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"
import { screenDataOf } from "@/server/data/screen-data"
import { readLimits } from "@/server/limits/read-limits"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { at, createFieldWorld } from "./testing-field"

// Each test starts from two approved phases, which is slow while other files run too.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 })

const world = createFieldWorld()

const { database, ctx, approvePhase } = world

let team: Team

const rowsOf = z.array(z.record(z.string(), z.json()))

const started = world.once(async (): Promise<Team> => {
  const made = await world.started()

  await approvePhase(made, "04B", 5)

  const [diagram] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: "prisma-flow--test.png",
      name: "prisma-flow.png",
      size: 1000,
      contentType: "image/png",
      uploadedBy: made.kwaku,
      projectId: made.id,
    })
    .returning({ id: files.id })

  const picture = `file:${diagram!.id}`

  await world.save(made, made.kwaku, SEARCH_STRATEGY, sampleSearch)
  await world.save(made, made.kwaku, SOURCE_SCREENING, sampleScreening)
  await world.save(made, made.kwaku, EVIDENCE_AND_PRIOR_ART, {
    ...sampleEvidence,
    prismaDiagram: { scene: picture, image: picture },
  })
  await world.save(made, made.kwaku, SYNTHESIS_AND_GAPS, sampleSynthesis)

  return made
})

const view = () => world.view(team, team.kwaku, "04C")

const wrong = async () =>
  (await view()).screens.map((screen) => [screen.toolId, screen.wrong])

const problems = async () => (await view()).checks.map((check) => check.problem)

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: rowsOf
      .parse(payload[table])
      .map((row) => (row.id === id ? { ...row, ...cell } : row)),
  }))

const setDropped = (droppedUnlisted: number) =>
  world.edit(team, team.kwaku, SOURCE_SCREENING, (payload) => ({
    ...payload,
    droppedUnlisted,
  }))

async function shown(toolId: string, version?: string, actor = team.kwaku) {
  const screen = await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  })

  return screen!
}

async function optionsOf(toolId: string, table: string, key: string) {
  const { tool } = await shown(toolId)
  const field = tool.fields.find((each) => each.key === table)

  const column =
    field?.type === "table"
      ? field.columns.find((each) => each.key === key)
      : undefined

  return column?.type === "select"
    ? column.options.map((option) => option.split(":")[0])
    : []
}

// With the release list on Yes and all three signatures on the work as it is, so only
// an answer or a check can be why.
const isRefused = async () =>
  (await refused(world.submitSigned(team, "04C", 9))) ===
  "This phase cannot be submitted yet."

const QUESTIONS = ["RQ-01", "RQ-02", "RQ-03", "RQ-04", "RQ-05"]

beforeEach(async () => {
  team = await started()
})

afterAll(async () => {
  await database.pool.end()
})

describe("the literature review while it is open", () => {
  it("has its four screens in order, with nothing missing and every check passed", async () => {
    const { state, screens, checks, releases } = await view()

    expect(state).toBe("open")
    expect(screens).toMatchObject([
      { toolId: SEARCH_STRATEGY, wrong: 0 },
      { toolId: SOURCE_SCREENING, wrong: 0 },
      { toolId: EVIDENCE_AND_PRIOR_ART, wrong: 0 },
      { toolId: SYNTHESIS_AND_GAPS, wrong: 0 },
    ])
    expect(checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["CHK-01", undefined],
      ["CHK-02", undefined],
      ["CHK-03", undefined],
      ["CHK-04", undefined],
      ["CHK-05", undefined],
      ["CHK-06", undefined],
    ])
    expect(releases.map(({ id }) => id)).toEqual([
      "REL-01",
      "REL-02",
      "REL-03",
      "REL-04",
    ])
  })

  it("offers the questions and objectives of the first phase", async () => {
    expect(await optionsOf(SEARCH_STRATEGY, "reviews", "answers")).toEqual([
      ...QUESTIONS,
      "OBJ-01",
      "OBJ-02",
      "OBJ-03",
      "OBJ-04",
    ])
    expect(await optionsOf(SOURCE_SCREENING, "sources", "questions")).toEqual(
      QUESTIONS
    )
  })

  it("can be submitted as the sample is, through the steps the refusals take", async () => {
    expect(await isRefused()).toBe(false)
    expect((await view()).state).toBe("in_review")
  })

  it("refuses a pick that is not in the first phase, though the checks take any", async () => {
    await setCell(SEARCH_STRATEGY, "reviews", "REV-01", { answers: "OBJ-09" })
    await setCell(SOURCE_SCREENING, "sources", "LIT-01", { questions: "RQ-09" })

    expect(await wrong()).toEqual([
      [SEARCH_STRATEGY, 1],
      [SOURCE_SCREENING, 1],
      [EVIDENCE_AND_PRIOR_ART, 0],
      [SYNTHESIS_AND_GAPS, 0],
    ])
    expect(await problems()).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect(await isRefused()).toBe(true)
  })

  it("saves counts that do not add up, and cannot be submitted with them", async () => {
    await setDropped(96)

    expect((await shown(SOURCE_SCREENING)).worked.unaccounted).toBe("3")
    expect((await problems())[1]).toBe(
      "The counts do not add up: 3 records are neither dropped nor listed."
    )
    expect(await wrong()).toEqual([
      [SEARCH_STRATEGY, 0],
      [SOURCE_SCREENING, 0],
      [EVIDENCE_AND_PRIOR_ART, 0],
      [SYNTHESIS_AND_GAPS, 0],
    ])
    expect(await isRefused()).toBe(true)
    expect((await view()).state).toBe("open")
  })

  it("follows the saved searches on the second screen", async () => {
    await setCell(SEARCH_STRATEGY, "searches", "QRY-05", { status: "Planned" })

    expect((await shown(SOURCE_SCREENING)).worked.unaccounted).toBe("-10")
    expect((await problems())[0]).toBe("Not settled yet: QRY-05.")
  })

  it("counts wrong numbers and a missing reason on the phase page", async () => {
    await setCell(SEARCH_STRATEGY, "searches", "QRY-01", { duplicates: 50 })
    await setCell(SEARCH_STRATEGY, "searches", "QRY-02", { found: 1.5 })
    await setCell(SOURCE_SCREENING, "sources", "LIT-01", {
      stage: "Excluded (Full)",
    })
    await setDropped(-1)

    expect(await wrong()).toEqual([
      [SEARCH_STRATEGY, 2],
      [SOURCE_SCREENING, 2],
      [EVIDENCE_AND_PRIOR_ART, 1],
      [SYNTHESIS_AND_GAPS, 0],
    ])
  })

  it("follows the limits, which say where they are used", async () => {
    const { limits } = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    for (const [key, value] of [
      ["min_searches", 4],
      ["min_unique_records", 50],
      ["min_included_sources", 8],
    ] as const) {
      expect(limits.find((limit) => limit.key === key)).toMatchObject({
        value,
        usedIn: [
          { phase: expect.stringContaining("Literature and earlier inventions") },
        ],
      })
    }

    await world.setLimit(team, "min_included_sources", "9")
    expect((await problems())[2]).toBe("Only 8 of 9 sources are included.")

    await world.setLimit(team, "min_included_sources", "11")

    const { tool, values, around } = await shown(SOURCE_SCREENING)

    expect(typedProblems(SOURCE_SCREENING, values, tool, around)).toEqual([
      { field: "sources", message: "Add at least 11 rows." },
    ])
  })

  it("is read by the supervisor, who cannot write, and by nobody outside", async () => {
    for (const toolId of [SEARCH_STRATEGY, SOURCE_SCREENING]) {
      const seen = await shown(toolId, undefined, team.lecturer)

      expect("screen" in seen && seen.screen.can.write).toBe(false)
      expect(await refused(shown(toolId, undefined, team.yaw))).toBe(
        "Page not found"
      )
    }
  })

  it("puts what the app works out in the PDF and the exported data", async () => {
    for (const [toolId, found] of [
      [SEARCH_STRATEGY, ["42", "4 of 4", "5 of 5", "134", "25", "109"]],
      [
        SOURCE_SCREENING,
        ["10 of 10", "134", "109", "100%", "8.3%", "7.3%", "Pass"],
      ],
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
        expect(data, `${toolId} data`).toContain(`"${value}"`)
        expect(printed, `${toolId} PDF`).toContain(`"${value}"`)
      }

      expect(printed.includes("not a legal opinion")).toBe(
        toolId === SEARCH_STRATEGY
      )
    }
  })
})

describe("the literature review once it is approved", () => {
  const changeAims = async (table: string, id: string, cell: JsonObject) => {
    await world.ask(team, team.kwaku, {
      workbook: "04A",
      screens: [RESEARCH_AIMS],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))
    await setCell(RESEARCH_AIMS, table, id, cell)
    await approvePhase(team, "04A", 22)

    return (await view()).marks.open
  }

  const usedIn = (marks: Awaited<ReturnType<typeof changeAims>>) =>
    marks.flatMap((mark) => mark.usedIn.map(({ toolId }) => toolId))

  it("is marked when a picked question changes, on all three screens that pick it", async () => {
    await approvePhase(team, "04C", 10)

    expect(
      usedIn(
        await changeAims("questions", "RQ-01", {
          question: "How does air velocity change the drying time?",
        })
      ).toSorted()
    ).toEqual([SEARCH_STRATEGY, SOURCE_SCREENING, EVIDENCE_AND_PRIOR_ART])
  })

  it("is marked when a picked objective changes, on the first screen", async () => {
    await approvePhase(team, "04C", 10)

    expect(
      usedIn(
        await changeAims("objectives", "OBJ-01", {
          statement: "Measure how thin layers of cassava mash dry.",
        })
      )
    ).toEqual([SEARCH_STRATEGY])
  })

  it("keeps its own answers and limits, then and now", async () => {
    await approvePhase(team, "04C", 10)
    await world.setLimit(team, "min_included_sources", "9")

    const fourth = async (version?: string) => {
      const { worked } = await shown(SOURCE_SCREENING, version)

      return {
        ...rowsOf.parse(worked.funnel)[3],
        unaccounted: worked.unaccounted,
      }
    }

    const kept = { target: "8", compliance: "Pass", unaccounted: "0" }

    expect(await problems()).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect(await fourth()).toMatchObject(kept)

    await world.ask(team, team.kwaku, {
      workbook: "04C",
      screens: [SEARCH_STRATEGY],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))
    await setCell(SEARCH_STRATEGY, "searches", "QRY-05", { status: "Planned" })

    expect(await fourth()).toMatchObject({
      target: "9",
      compliance: "Low",
      unaccounted: "-10",
    })
    expect(await fourth("1")).toMatchObject(kept)
  })
})
