import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridSourcesOf, itemGridOf } from "@imhogen/engine/fields/item-grid"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { files } from "@/db/schema"
import {
  CRITERIA_AND_WEIGHTS,
  EVIDENCE_AND_PRIOR_ART,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleCriteria, sampleRegistry } from "@/scripts/db/seed-benchmark"
import { sampleEvidence, sampleSynthesis } from "@/scripts/db/seed-evidence"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"
import { screenDataOf } from "@/server/data/screen-data"
import { readLimits } from "@/server/limits/read-limits"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { at, createFieldWorld } from "./testing-field"

vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 })

const world = createFieldWorld()

const { database, ctx } = world

let team: Team

const rowsOf = z.array(z.record(z.string(), z.json()))

// A research team whose literature review is approved, with the sample on both screens.
const started = world.once(async (): Promise<Team> => {
  const made = await world.started()

  await world.approvePhase(made, "04B", 5)

  const [diagram] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: "prisma-flow--benchmark.png",
      name: "prisma-flow.png",
      size: 1000,
      contentType: "image/png",
      uploadedBy: made.kwaku,
      projectId: made.id,
    })
    .returning({ id: files.id })

  const picture = `file:${diagram!.id}`

  for (const [toolId, values] of [
    [SEARCH_STRATEGY, sampleSearch],
    [SOURCE_SCREENING, sampleScreening],
    [
      EVIDENCE_AND_PRIOR_ART,
      { ...sampleEvidence, prismaDiagram: { scene: picture, image: picture } },
    ],
    [SYNTHESIS_AND_GAPS, sampleSynthesis],
  ] as const) {
    await world.save(made, made.kwaku, toolId, values)
  }

  await world.approvePhase(made, "04C", 7)
  await world.save(made, made.kwaku, CRITERIA_AND_WEIGHTS, sampleCriteria)
  await world.save(made, made.kwaku, TECH_REGISTRY, sampleRegistry)

  return made
})

beforeEach(async () => {
  team = await started()
})

afterAll(async () => {
  await database.pool.end()
})

const view = () => world.view(team, team.kwaku, "04D")

const problems = async () => (await view()).checks.map(({ problem }) => problem)

const wrong = async () => (await view()).screens.map((screen) => screen.wrong)

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const editRows = (
  toolId: string,
  table: string,
  change: (rows: z.output<typeof rowsOf>) => JsonObject[]
) =>
  edit(toolId, (payload) => ({
    ...payload,
    [table]: change(rowsOf.parse(payload[table])),
  }))

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  editRows(toolId, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

const without = (toolId: string, table: string, id: string) =>
  editRows(toolId, table, (rows) => rows.filter((row) => row.id !== id))

const shown = async (toolId: string, version?: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

// The grid as the page draws it: its rows by ID and name, and the saved values.
async function grid(version?: string) {
  const { tool, values } = await shown(TECH_REGISTRY, version)
  const field = tool.fields.find(({ key }) => key === "rawData")

  if (field?.type !== "itemGrid") {
    throw new Error("There is no grid")
  }

  const { items, rows } = gridSourcesOf(field, values)

  return {
    items: items.map(({ id, name }) => `${id} ${name}`),
    rows: new Map(rows.map(({ id, texts }) => [id, texts.name])),
    cells: itemGridOf(values.rawData).cells,
  }
}

const isRefused = async () =>
  (await refused(world.submitSigned(team, "04D", 9))) ===
  "This phase cannot be submitted yet."

describe("P4.1 and P4.2 while 04D is open", () => {
  it("are complete with the sample, which can be submitted", async () => {
    expect((await view()).screens).toMatchObject([
      { toolId: CRITERIA_AND_WEIGHTS, name: "Criteria & Weights", wrong: 0 },
      { toolId: TECH_REGISTRY, name: "Tech & Market Registry", wrong: 0 },
    ])
    expect(await problems()).toEqual([undefined, undefined])
    expect(await isRefused()).toBe(false)
    expect((await view()).state).toBe("in_review")
  })

  it("save weights that total 98%, and cannot be submitted with them", async () => {
    await setCell(CRITERIA_AND_WEIGHTS, "criteria", "CRT-06", { weight: 8 })

    expect((await shown(CRITERIA_AND_WEIGHTS)).worked.totalWeight).toBe("98.0%")
    expect(await problems()).toEqual([
      "The weights total 98.0%. They must total 100%.",
      undefined,
    ])
    expect(await wrong()).toEqual([1, 0])
    expect(await isRefused()).toBe(true)
  })

  it("count every wrong answer of a row on the phase page", async () => {
    await setCell(TECH_REGISTRY, "alternatives", "ALT-01", {
      trl: 6.5,
      dataYear: 25,
      shortName: "Solar",
    })

    // The repeated name is wrong in both rows.
    expect(await wrong()).toEqual([0, 4])
  })

  it("name the option that misses a value, and cannot be submitted without it", async () => {
    await edit(TECH_REGISTRY, (payload) => {
      const held = itemGridOf(payload.rawData)

      return {
        ...payload,
        rawData: {
          ...held,
          cells: {
            ...held.cells,
            "ALT-02": { ...held.cells["ALT-02"], "CRT-03": {} },
          },
        },
      }
    })

    expect((await shown(TECH_REGISTRY)).worked.valuesFilled).toBe("29 of 30")
    expect(await problems()).toEqual([undefined, "Values missing: ALT-02."])
    expect(await isRefused()).toBe(true)
  })

  it("keep each value with its option and its criterion", async () => {
    const before = await grid()

    expect(before.items).toEqual([
      "ALT-01 Diesel",
      "ALT-02 Biomass",
      "ALT-03 Hybrid",
      "ALT-04 Solar",
      "ALT-05 Electric",
    ])

    await setCell(CRITERIA_AND_WEIGHTS, "criteria", "CRT-01", {
      name: "Heat per kilogram of water",
    })

    const renamed = await grid()

    expect(renamed.rows.get("CRT-01")).toBe("Heat per kilogram of water")
    expect(renamed.cells).toEqual(before.cells)

    await without(TECH_REGISTRY, "alternatives", "ALT-02")

    const { "ALT-02": gone, ...others } = before.cells

    expect(gone).toBeDefined()
    expect((await grid()).cells).toEqual(others)
    expect((await shown(TECH_REGISTRY)).worked.valuesFilled).toBe("24 of 24")

    await without(CRITERIA_AND_WEIGHTS, "criteria", "CRT-03")

    expect((await grid()).rows.has("CRT-03")).toBe(false)
    expect((await shown(TECH_REGISTRY)).worked.valuesFilled).toBe("20 of 20")
  })

  it("never give the ID of a removed option again", async () => {
    await without(TECH_REGISTRY, "alternatives", "ALT-05")
    await editRows(TECH_REGISTRY, "alternatives", (rows) => [
      ...rows,
      { technology: "Heat pump cabinet", shortName: "Cabinet" },
    ])

    expect((await grid()).items.at(-1)).toBe("ALT-06 Cabinet")
    expect((await shown(TECH_REGISTRY)).worked.valuesFilled).toBe("24 of 30")
  })

  it("follow the two limits, which say where they are used", async () => {
    const { limits } = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    for (const [key, value, check] of [
      ["min_benchmark_options", 4, "CHK-02 Enough options, no value missing"],
      [
        "min_benchmark_criteria",
        6,
        "CHK-01 Boundaries locked, criteria approved, weights total 100%",
      ],
    ] as const) {
      expect(limits.find((limit) => limit.key === key)).toMatchObject({
        value,
        usedIn: [{ phase: "P4 Compare technologies", checks: [check] }],
      })
    }

    await world.setLimit(team, "min_benchmark_options", "6")

    const { tool, values, around } = await shown(TECH_REGISTRY)

    expect(typedProblems(TECH_REGISTRY, values, tool, around)).toEqual([
      { field: "alternatives", message: "Add at least 6 rows." },
    ])
    expect(await problems()).toEqual([
      undefined,
      "Only 5 of 6 options are included.",
    ])
  })

  it("have their worked-out values in the PDF and in Export data", async () => {
    for (const [toolId, values] of [
      [CRITERIA_AND_WEIGHTS, ["4 of 4", "6 of 6", "100.0%"]],
      [TECH_REGISTRY, ["5 of 5", "4 of 5", "3 of 5", "8.0", "30 of 30"]],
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

      for (const value of values) {
        expect(data, `${toolId} data`).toContain(`"${value}"`)
        expect(printed, `${toolId} PDF`).toContain(`"${value}"`)
      }

      if (toolId === TECH_REGISTRY) {
        expect(printed).toContain("ALT-05 Electric")
        expect(printed).toContain("MJ/kg H2O evap")
      }
    }
  })

  it("are only read by the supervisor, and not there for an outsider", async () => {
    for (const toolId of [CRITERIA_AND_WEIGHTS, TECH_REGISTRY]) {
      const seen = await shown(toolId, undefined, team.lecturer)

      expect("screen" in seen && seen.screen.can.write).toBe(false)
      expect(await refused(shown(toolId, undefined, team.yaw))).toBe(
        "Page not found"
      )
    }
  })
})

describe("an approved comparison", () => {
  it("keeps its own answers and limits, and so does its first version", async () => {
    await world.approvePhase(team, "04D", 10)
    await world.setLimit(team, "min_benchmark_options", "6")

    expect(await view()).toMatchObject({ state: "approved" })
    expect(await problems()).toEqual([undefined, undefined])

    await world.ask(team, team.kwaku, {
      workbook: "04D",
      screens: [CRITERIA_AND_WEIGHTS, TECH_REGISTRY],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))
    await setCell(CRITERIA_AND_WEIGHTS, "criteria", "CRT-01", { name: "Heat" })
    await without(CRITERIA_AND_WEIGHTS, "criteria", "CRT-06")

    expect((await problems())[1]).toBe("Only 5 of 6 options are included.")
    expect((await shown(TECH_REGISTRY)).worked.valuesFilled).toBe("25 of 25")
    expect((await grid()).rows.get("CRT-01")).toBe("Heat")

    const first = await grid("1")

    expect(first.rows.get("CRT-01")).toBe("Specific Thermal Energy Consumption")
    expect(first.rows.has("CRT-06")).toBe(true)
    expect((await shown(TECH_REGISTRY, "1")).worked.valuesFilled).toBe(
      "30 of 30"
    )
    expect((await shown(CRITERIA_AND_WEIGHTS, "1")).worked.totalWeight).toBe(
      "100.0%"
    )
  })
})
