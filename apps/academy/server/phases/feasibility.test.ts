import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "@/scripts/db/seed-feasibility"
import { screenDataOf } from "@/server/data/screen-data"
import { readLimits } from "@/server/limits/read-limits"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { readKeptScreen } from "./read-version"
import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { createComparisonWorld } from "./testing-comparison"
import { at } from "./testing-field"
import { workedValues } from "./worked-values"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createComparisonWorld()

const { database, ctx } = world

const SCREENS = [
  REQS_AND_CONSTRAINTS,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
  RISK_AND_GO_NO_GO,
] as const

// The comparison is approved, and all four screens of 04E hold the sample.
const assessed = world.once(async (): Promise<Team> => {
  const made = await world.compared()

  await world.approvePhase(made, "04D", 10)
  await world.setLimit(made, "capex_ceiling", "265000")
  await world.save(made, made.kwaku, REQS_AND_CONSTRAINTS, sampleRequirements)
  await world.save(made, made.kwaku, SUBSYSTEMS_AND_TRL, sampleSubsystems)
  await world.save(made, made.kwaku, TRADE_STUDY_AND_SUPPLY, sampleTradeStudy)
  await world.save(made, made.kwaku, RISK_AND_GO_NO_GO, sampleRiskAndDecision)

  return made
})

let team: Team

beforeEach(async () => {
  team = await assessed()
})

afterAll(async () => {
  await database.pool.end()
})

const rowsOf = z.array(z.record(z.string(), z.json()))

const view = () => world.view(team, team.kwaku, "04E")

const problemOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!.problem

const wrongOn = async (toolId: string) =>
  (await view()).screens.find((screen) => screen.toolId === toolId)!.wrong

const shown = async (toolId: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId },
  }))!

const editRows = (
  toolId: string,
  table: string,
  change: (rows: JsonObject[]) => JsonObject[]
) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: change(rowsOf.parse(payload[table])),
  }))

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  editRows(toolId, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

const costsNow = async () =>
  rowsOf.parse((await shown(TRADE_STUDY_AND_SUPPLY)).worked.costs)

describe("P5.1 to P5.4 while 04E is open", () => {
  it("are complete with the sample, picks of earlier phases included", async () => {
    const { screens, checks, releases } = await view()

    expect(screens.map(({ toolId }) => toolId)).toEqual([...SCREENS])

    for (const toolId of SCREENS) {
      expect(await wrongOn(toolId), toolId).toBe(0)
    }

    expect(checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["CHK-01", undefined],
      ["CHK-02", undefined],
      ["CHK-03", undefined],
      ["CHK-04", undefined],
      ["CHK-05", undefined],
    ])
    expect(releases.map(({ id, owner }) => [id, owner])).toEqual([
      ["REL-01", "DE"],
      ["REL-02", "DE"],
      ["REL-03", "AN"],
      ["REL-04", "AN"],
    ])
  })

  it("give a new approach a row on P5.3, and miss its fuel cost before P5.3 is saved", async () => {
    const before = await costsNow()

    await editRows(REQS_AND_CONSTRAINTS, "approaches", (rows) => [
      ...rows,
      {
        concept: "Electric Heat-Pump Dryer",
        architecture: "Closed-loop heat pump",
        capex: 300_000,
        strength: "No flue gas",
        risk: "Grid outages",
        selected: "Excluded",
      },
    ])

    expect(await problemOf("CHK-03")).toBe("Fuel cost missing: SOL-04.")
    expect((await costsNow()).map(({ id }) => id)).toEqual([
      "SOL-01",
      "SOL-02",
      "SOL-03",
      "SOL-04",
    ])
    expect((await costsNow())[3]).toMatchObject({
      capex: "300,000",
      delta: "35,000",
      annual: "-",
      withinCap: "No",
    })
    expect(await wrongOn(TRADE_STUDY_AND_SUPPLY)).toBe(1)

    await editRows(REQS_AND_CONSTRAINTS, "approaches", (rows) =>
      rows.filter(({ id }) => id !== "SOL-04")
    )

    expect(await costsNow()).toEqual(before)
    expect(await problemOf("CHK-03")).toBeUndefined()
  })

  it("keep each fuel cost with its approach when one before it is removed", async () => {
    const before = await costsNow()

    await editRows(REQS_AND_CONSTRAINTS, "approaches", (rows) =>
      rows.filter(({ id }) => id !== "SOL-02")
    )

    expect(await costsNow()).toEqual(before.filter(({ id }) => id !== "SOL-02"))
  })

  it("count each wrong answer on the phase page, and still save it", async () => {
    await setCell(REQS_AND_CONSTRAINTS, "approaches", "SOL-02", {
      selected: "Primary",
      capex: 0,
    })
    await setCell(SUBSYSTEMS_AND_TRL, "subsystems", "SUB-01", { current: 10 })
    await setCell(SUBSYSTEMS_AND_TRL, "subsystems", "SUB-02", { target: 3 })
    await setCell(TRADE_STUDY_AND_SUPPLY, "costs", "SOL-01", { fuel: -1 })
    await world.edit(team, team.kwaku, TRADE_STUDY_AND_SUPPLY, (payload) => ({
      ...payload,
      capacity: 0,
    }))
    await setCell(RISK_AND_GO_NO_GO, "risks", "RSK-01", { initS: 6 })
    await setCell(RISK_AND_GO_NO_GO, "risks", "RSK-02", { postL: 0 })

    for (const toolId of SCREENS) {
      expect(await wrongOn(toolId), toolId).toBe(2)
    }
  })

  it("refuse a result that somebody sends", async () => {
    for (const [toolId, table, id, cell] of [
      [SUBSYSTEMS_AND_TRL, "subsystems", "SUB-01", { gap: "0" }],
      [TRADE_STUDY_AND_SUPPLY, "costs", "SOL-01", { payback: "0.10" }],
      [TRADE_STUDY_AND_SUPPLY, "readiness", "OPS-01", { gate: "Pass" }],
      [RISK_AND_GO_NO_GO, "risks", "RSK-01", { residScore: "1" }],
    ] as const) {
      expect(await refused(setCell(toolId, table, id, cell)), toolId).not.toBe(
        ""
      )
    }

    expect((await costsNow())[0]!.payback).toBe("0.75")
  })

  it("follow the five limits, which say where they are used", async () => {
    const { limits } = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    for (const [key, value, checks] of [
      [
        "min_feasibility_requirements",
        6,
        [
          "CHK-01 Requirements and approaches complete",
          "CHK-05 The result fits the numbers",
        ],
      ],
      [
        "min_subsystems",
        5,
        [
          "CHK-02 Subsystems and gaps complete",
          "CHK-05 The result fits the numbers",
        ],
      ],
      [
        "capex_ceiling",
        265_000,
        [
          "CHK-03 Costs and readiness complete",
          "CHK-05 The result fits the numbers",
        ],
      ],
      ["min_average_trl", 4.5, ["CHK-05 The result fits the numbers"]],
      ["max_payback_years", 2, ["CHK-05 The result fits the numbers"]],
    ] as const) {
      expect(limits.find((limit) => limit.key === key)).toMatchObject({
        value,
        usedIn: [{ phase: "P5 Feasibility", checks: [...checks] }],
      })
    }

    await world.setLimit(team, "min_subsystems", "7")
    await world.setLimit(team, "capex_ceiling", "200000")

    expect(await wrongOn(SUBSYSTEMS_AND_TRL)).toBe(1)
    expect(await problemOf("CHK-02")).toBe(
      "Only 6 of 7 subsystems are complete."
    )
    expect((await costsNow()).map(({ withinCap }) => withinCap)).toEqual([
      "No",
      "Yes",
      "No",
    ])
    expect(await problemOf("CHK-03")).toBeUndefined()
  })

  it("have their worked-out values in the PDF and in Export data", async () => {
    for (const [toolId, values] of [
      [REQS_AND_CONSTRAINTS, ["6 of 6", "0"]],
      [
        SUBSYSTEMS_AND_TRL,
        [
          "SOL-01 Hybrid Solar-Thermal + Biomass Gasifier",
          "5.50",
          "6.67",
          "6 of 6",
          "4 of 4",
        ],
      ],
      [
        TRADE_STUDY_AND_SUPPLY,
        ["-20,000", "139,200", "328,800", "0.75", "Yes", "Pass", "5 of 5"],
      ],
      [
        RISK_AND_GO_NO_GO,
        [
          "16",
          "6",
          "0",
          "6 of 6 met or conditional, 0 blockers",
          "Average TRL 5.50, 6 gaps to close",
          "SOL-01: GHS 245,000, 0.75 years",
          "5 of 5 passed",
          "Highest residual 6, 0 critical",
          "Passed",
          "P6, then P7",
        ],
      ],
    ] as const) {
      const input = { recordId: (await shown(toolId)).recordId! }
      const asked = { ctx: ctx(team.kwaku), input, now: NOW }
      const data = JSON.stringify(await screenDataOf(asked))
      const { content } = await screenContent(asked)
      const printed = JSON.stringify(content.sections)

      for (const value of values) {
        expect(data, `${toolId} data`).toContain(`"${value}"`)
        expect(printed, `${toolId} PDF`).toContain(`"${value}"`)
      }
    }
  })

  it("are only read by the supervisor, and not there for an outsider", async () => {
    for (const toolId of SCREENS) {
      const seen = await shown(toolId, team.lecturer)

      expect("screen" in seen && seen.screen.can.write).toBe(false)
      expect(await refused(shown(toolId, team.yaw))).toBe("Page not found")
    }
  })
})

describe("an approved 04E", () => {
  it("keeps the ceiling it was approved with", async () => {
    await world.approvePhase(team, "04E", 20)
    await world.setLimit(team, "capex_ceiling", "200000")

    expect((await costsNow())[0]).toMatchObject({
      delta: "-20,000",
      withinCap: "Yes",
    })
  })

  it("keeps version 1's old payback, summary and limits after reopening and changing a cost", async () => {
    await world.approvePhase(team, "04E", 20)

    await world.ask(team, team.kwaku, {
      workbook: "04E",
      screens: [TRADE_STUDY_AND_SUPPLY],
      now: at(25),
    })
    await world.reopen(team, team.lecturer, at(26))

    // Change fuel cost of SOL-01 and tighten the limits on the reopened phase.
    await setCell(TRADE_STUDY_AND_SUPPLY, "costs", "SOL-01", { fuel: 150 })
    await world.setLimit(team, "capex_ceiling", "200000")
    await world.setLimit(team, "max_payback_years", "1")

    // The open working copy reflects the new fuel cost and new limits.
    expect((await costsNow())[0]).toMatchObject({
      delta: "45,000",
      payback: "2.27",
      withinCap: "No",
    })

    const openSummary = rowsOf.parse(
      (await shown(RISK_AND_GO_NO_GO)).worked.summary
    )

    expect(openSummary[2]).toMatchObject({
      section: "Cost & Payback",
      outcome: "SOL-01: GHS 245,000, 2.27 years",
      status: "Failed",
    })

    // Version 1 keeps its own kept answers and limits.
    const v1Trade = await readKeptScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: TRADE_STUDY_AND_SUPPLY,
        version: "1",
      },
    })

    const v1Costs = rowsOf.parse(
      workedValues(v1Trade.tool, v1Trade.shown, v1Trade.around).worked.costs
    )

    expect(v1Costs[0]).toMatchObject({
      delta: "-20,000",
      payback: "0.75",
      withinCap: "Yes",
    })
    expect(v1Trade.around.limits).toMatchObject({
      capex_ceiling: 265_000,
      max_payback_years: 2,
    })

    const v1Risk = await readKeptScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: RISK_AND_GO_NO_GO,
        version: "1",
      },
    })

    const v1Summary = rowsOf.parse(
      workedValues(v1Risk.tool, v1Risk.shown, v1Risk.around).worked.summary
    )

    expect(v1Summary[2]).toMatchObject({
      section: "Cost & Payback",
      outcome: "SOL-01: GHS 245,000, 0.75 years",
      target: "CAPEX at most GHS 265,000, payback at most 2 years",
      status: "Passed",
    })
  })
})

describe("a change in an earlier phase", () => {
  it("marks 04E once an option it picks is changed and approved again", async () => {
    expect((await view()).marks.open).toEqual([])

    await world.ask(team, team.kwaku, {
      workbook: "04D",
      screens: [TECH_REGISTRY],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))
    await setCell(TECH_REGISTRY, "alternatives", "ALT-03", {
      shortName: "Solar hybrid",
    })
    await world.approvePhase(team, "04D", 22)

    const { open } = (await view()).marks

    expect(open).toHaveLength(1)
    expect(JSON.stringify(open)).toContain("alternatives")
  })
})
