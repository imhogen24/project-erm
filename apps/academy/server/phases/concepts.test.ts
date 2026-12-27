import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  FUNCTION_STRUCTURE,
  MORPH_MATRIX,
  ORGANS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"

import { screenWithLists } from "./pick-lists"
import { readKeptScreen } from "./read-version"
import { createReviewWorld, refused, withCell, type Team } from "./testing"
import { at } from "./testing-marks"

// Each test takes a project through at least one approval.
vi.setConfig({ testTimeout: 30_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const secondPhase = world.once(async () => {
  const made = await world.setUp()

  await world.submitted(made)
  await world.approve(made, made.lecturer, { now: at(1) })
  await world.fillConcepts(made)

  return made
})

beforeEach(async () => {
  team = await secondPhase()
})

afterAll(async () => {
  await database.pool.end()
})

const rowsOf = z.array(z.record(z.string(), z.json()))

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const withoutRow =
  (table: string, id: string) =>
  (payload: JsonObject): JsonObject => ({
    ...payload,
    [table]: rowsOf.parse(payload[table]).filter((row) => row.id !== id),
  })

const payloadOf = async (toolId: string) =>
  (await world.records(team)).find((record) => record.toolId === toolId)!
    .payload

const page = () => world.view(team, team.kwaku, "02B")

const wrongOn = async (toolId: string) =>
  (await page()).screens.find((screen) => screen.toolId === toolId)!.wrong

const checkOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)!

const optionsIn = (tool: ToolDefinition, table: string, column: string) => {
  const field = tool.fields.find(({ key }) => key === table)

  const found =
    field?.type === "table"
      ? field.columns.find(({ key }) => key === column)
      : undefined

  return found?.type === "select" ? found.options : []
}

const listsNow = (toolId: string) =>
  screenWithLists(database, team.id, getTool(toolId)!)

describe("the second phase", () => {
  it("is complete with the sheet's sample, and says what each check found", async () => {
    const view = await page()

    expect(view.isComplete).toBe(true)
    expect(
      view.checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["G-2.1", "4 of 4 operands, 5 of 5 operators, 7 stages", undefined],
      ["G-2.2", "14 functions, 6 evoked", undefined],
      ["G-2.3", "100.0%, 8 of 8 rows", undefined],
      ["G-2.4", "3 concepts, 1 viable", undefined],
      ["G-2.5", "C1, Believe 0.831, Pugh 4.79", undefined],
      ["G-2.6", "8 of 8", undefined],
      ["G-2.7", "0", undefined],
    ])
  })

  it.each<[string, string, number, JsonObject, string, string]>([
    [
      TRANSFORMATION,
      "operands",
      1,
      { environment: "", informationSystem: "" },
      "G-2.1",
      "Not mapped yet: Energy (E).",
    ],
    [
      FUNCTION_STRUCTURE,
      "functions",
      3,
      { name: "Tubers" },
      "G-2.2",
      "Not ready: FID-04.",
    ],
    [
      MORPH_MATRIX,
      "matrix",
      7,
      { weight: 5 },
      "G-2.3",
      "The weights total 98.0%.",
    ],
    [ORGANS, "organs", 4, { frozen: "No" }, "G-2.6", "Not frozen: ORG-05."],
  ])(
    "keeps a draft of %s that fails its check, and is not submitted",
    async (toolId, table, row, cell, id, problem) => {
      await edit(toolId, (payload) => withCell(payload, table, row, cell))

      expect((await checkOf(id)).problem).toBe(problem)
      expect(await refused(world.submit(team, team.kwaku, at(2), "02B"))).toBe(
        "This phase cannot be submitted yet."
      )
    }
  )

  it("counts a removed stage as wrong on both screens that picked it", async () => {
    await edit(TRANSFORMATION, withoutRow("stages", "SID-03"))

    const stages = rowsOf.parse((await payloadOf(TRANSFORMATION)).stages)

    expect(stages.map(({ id }) => id)).toEqual([
      "SID-01",
      "SID-02",
      "SID-04",
      "SID-05",
      "SID-06",
      "SID-07",
    ])
    // Next of SID-02 and Prev of SID-04; then FID-05 and FID-14.
    expect(await wrongOn(TRANSFORMATION)).toBe(2)
    expect(await wrongOn(FUNCTION_STRUCTURE)).toBe(2)
  })

  it("offers a stage as soon as it is saved, once it has a name", async () => {
    const add = (row: JsonObject) =>
      edit(TRANSFORMATION, (payload) => ({
        ...payload,
        stages: [...rowsOf.parse(payload.stages), row],
      }))

    const offered = async () =>
      optionsIn(await listsNow(FUNCTION_STRUCTURE), "functions", "stages")

    await add({ activity: "Not named yet" })
    expect(await offered()).toHaveLength(7)
    await add({ name: "Press Mash" })
    expect(await offered()).toContain("SID-09: Press Mash")
  })
})

describe("an earlier version", () => {
  it("still shows a function that was removed since on every screen, with nothing wrong", async () => {
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(3) })
    await world.ask(team, team.kwaku, { workbook: "02B", now: at(4) })
    await world.reopen(team, team.lecturer, at(5))

    // FID-03, and every pick of it. No row or organ held only that.
    const picked =
      (table: string, column: string) => (payload: JsonObject) => ({
        ...payload,
        [table]: rowsOf.parse(payload[table]).map((row) => ({
          ...row,
          [column]: String(row[column])
            .split(", ")
            .filter((id) => id !== "FID-03")
            .join(", "),
        })),
      })

    await edit(FUNCTION_STRUCTURE, withoutRow("functions", "FID-03"))
    await edit(MORPH_MATRIX, picked("matrix", "functions"))
    await edit(ORGANS, picked("organs", "functions"))
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(6), "02B")
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(7) })
    expect((await page()).approvedVersion).toBe(2)

    const kept = (toolId: string) =>
      readKeptScreen({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId, version: "1" },
      })

    const gone = "FID-03: Abrade Outer Cortex"

    for (const [toolId, table] of [
      [MORPH_MATRIX, "matrix"],
      [ORGANS, "organs"],
    ] as const) {
      const { tool, shown } = await kept(toolId)

      expect(optionsIn(tool, table, "functions")).toContain(gone)
      expect(JSON.stringify(shown[table])).toContain("FID-03")
      expect(typedProblems(toolId, shown, tool)).toEqual([])
      expect(
        optionsIn(await listsNow(toolId), table, "functions")
      ).not.toContain(gone)
    }

    for (const toolId of [TRANSFORMATION, FUNCTION_STRUCTURE]) {
      const { tool, shown } = await kept(toolId)

      expect(typedProblems(toolId, shown, tool)).toEqual([])
    }

    expect(
      rowsOf
        .parse((await kept(FUNCTION_STRUCTURE)).shown.functions)
        .map(({ id }) => id)
    ).toContain("FID-03")
  })
})
