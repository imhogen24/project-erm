import type { JsonObject } from "@imhogen/engine/db/schema"
import { itemGridWorkedOf } from "@imhogen/engine/fields/item-grid"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { projectPhases } from "@/db/schema"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  SENSITIVITY_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { screenDataOf } from "@/server/data/screen-data"
import { readLimits } from "@/server/limits/read-limits"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import { readChapterReview } from "@/server/thesis/read-review"
import { approveChapter, handOverChapter } from "@/server/thesis/review-chapter"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { createComparisonWorld } from "./testing-comparison"
import { at } from "./testing-field"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createComparisonWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.compared()
})

afterAll(async () => {
  await database.pool.end()
})

const rowsOf = z.array(z.record(z.string(), z.json()))

const view = () => world.view(team, team.kwaku, "04D")

const checkOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!

const wrongOn = async (toolId: string) =>
  (await view()).screens.find((screen) => screen.toolId === toolId)!.wrong

const shown = async (toolId: string, version?: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const editRows = (
  toolId: string,
  table: string,
  change: (row: JsonObject, index: number) => JsonObject
) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: rowsOf.parse(payload[table]).map(change),
  }))

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  editRows(toolId, table, (row) => (row.id === id ? { ...row, ...cell } : row))

const weigh = (...weights: number[]) =>
  editRows(CRITERIA_AND_WEIGHTS, "criteria", (row, index) => ({
    ...row,
    weight: weights[index]!,
  }))

const CLOSE = [10, 10, 10, 52, 10, 8]

const isRefused = async () =>
  (await refused(world.submitSigned(team, "04D", 9))) ===
  "This phase cannot be submitted yet."

const totalsOf = async (version?: string) =>
  itemGridWorkedOf((await shown(NORMALIZED_MCDA, version)).worked.scoresWorked)
    .foot.total!.items

describe("P4.3 and P4.4 while 04D is open", () => {
  it("are complete with the sample, which can be submitted and approved", async () => {
    const { screens, checks, releases } = await view()

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [CRITERIA_AND_WEIGHTS, 0],
      [TECH_REGISTRY, 0],
      [NORMALIZED_MCDA, 0],
      [SENSITIVITY_AND_GAPS, 0],
    ])
    expect(checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["CHK-01", undefined],
      ["CHK-02", undefined],
      ["CHK-03", undefined],
      ["CHK-04", undefined],
      ["CHK-05", undefined],
    ])
    expect(releases).toHaveLength(4)

    await world.approvePhase(team, "04D", 10)

    expect((await view()).state).toBe("approved")
    expect((await world.view(team, team.kwaku, "04E")).state).toBe("open")
  })

  it("cannot be submitted while the winner changes", async () => {
    await weigh(...CLOSE)

    expect((await shown(NORMALIZED_MCDA)).worked.winner).toBe(
      "ALT-03 Hybrid, 3.92"
    )

    const { worked } = await shown(SENSITIVITY_AND_GAPS)

    expect(worked).toMatchObject({
      sameWinner: "2 of 3",
      robustness: "Sensitive to weights",
    })
    expect(rowsOf.parse(worked.scenarios)[0]).toMatchObject({
      winner: "ALT-04",
      same: "No",
    })
    expect((await checkOf("CHK-04")).problem).toBe(
      "The winner changes: SEN-01."
    )
    expect(await isRefused()).toBe(true)
  })

  it("cannot be submitted with an open gap", async () => {
    await setCell(SENSITIVITY_AND_GAPS, "gaps", "GAP-B04", { status: "Open" })

    expect((await checkOf("CHK-05")).problem).toBe("Not settled yet: GAP-B04.")
    expect(await isRefused()).toBe(true)
  })

  it("follow an option that is left out on P4.2", async () => {
    await setCell(TECH_REGISTRY, "alternatives", "ALT-04", { included: "No" })

    expect(await totalsOf()).toMatchObject({
      "ALT-03": { score: "4.72" },
      "ALT-04": { score: "-" },
    })
    expect(await wrongOn(NORMALIZED_MCDA)).toBe(1)

    const { tool, values, around } = await shown(NORMALIZED_MCDA)

    expect(typedProblems(NORMALIZED_MCDA, values, tool, around)).toEqual([
      {
        field: "tradeoffs",
        row: 3,
        column: "alternative",
        message: "ALT-04 is not one of the options",
      },
    ])
    // A gap may still be about it, so every option is offered there.
    const { tool: sensitivity } = await shown(SENSITIVITY_AND_GAPS)
    const gaps = sensitivity.fields.find(({ key }) => key === "gaps")

    expect(
      gaps?.type === "table" &&
        gaps.columns.find(({ key }) => key === "targets")
    ).toMatchObject({
      options: expect.arrayContaining(["ALT-04: Solar", "ALT-05: Electric"]),
    })
  })

  it("refuse a score, a weight or a base case that somebody sends", async () => {
    const sent: [string, string, JsonObject][] = [
      [
        NORMALIZED_MCDA,
        "scores",
        { own: { "CRT-01": { weight: "90%" } }, cells: {} },
      ],
      [
        SENSITIVITY_AND_GAPS,
        "scenarioScores",
        { own: { "ALT-01": { base: "5.00" } }, cells: {} },
      ],
    ]

    for (const [toolId, field, value] of sent) {
      expect(
        await refused(
          world.edit(team, team.kwaku, toolId, (payload) => ({
            ...payload,
            [field]: value,
          }))
        )
      ).toBeDefined()
      expect((await shown(toolId)).values[field]).toBeUndefined()
    }
  })

  it("follow the shift the supervisor sets", async () => {
    const { limits } = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    expect(limits.find(({ key }) => key === "sensitivity_shift")).toMatchObject(
      {
        value: 10,
        usedIn: [
          {
            phase: "P4 Compare technologies",
            checks: ["CHK-04 The winner holds when the weights change"],
          },
        ],
      }
    )

    await world.setLimit(team, "sensitivity_shift", "15")

    const { tool, values, around } = await shown(SENSITIVITY_AND_GAPS)

    expect(typedProblems(SENSITIVITY_AND_GAPS, values, tool, around)).toEqual([
      {
        field: "scenarios",
        row: 1,
        column: "less",
        message: "CRT-05 weighs 10.0%, so 15% cannot be taken off.",
      },
    ])
    expect(await wrongOn(SENSITIVITY_AND_GAPS)).toBe(1)
    expect(await isRefused()).toBe(true)
  })

  it("have their worked-out values in the PDF and in Export data", async () => {
    for (const [toolId, values] of [
      [
        NORMALIZED_MCDA,
        ["25.0%", "100.0%", "3.34", "4.51", "ALT-03 Hybrid, 4.51"],
      ],
      [
        SENSITIVITY_AND_GAPS,
        [
          "2.85",
          "4.37",
          "CRT-04 25.0%, CRT-02 10.0%",
          "3 of 3",
          "Robust winner",
          "4 of 4",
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
    for (const toolId of [NORMALIZED_MCDA, SENSITIVITY_AND_GAPS]) {
      const seen = await shown(toolId, undefined, team.lecturer)

      expect("screen" in seen && seen.screen.can.write).toBe(false)
      expect(await refused(shown(toolId, undefined, team.yaw))).toBe(
        "Page not found"
      )
    }
  })
})

async function changeWeights(now: number) {
  await world.ask(team, team.kwaku, {
    workbook: "04D",
    screens: [CRITERIA_AND_WEIGHTS],
    now: at(now),
  })
  await world.reopen(team, team.lecturer, at(now + 1))
  // CRT-01 and CRT-03 trade five points: the same winner, with another total.
  await weigh(30, 20, 15, 15, 10, 10)
}

describe("an approved ranking", () => {
  it("keeps its totals, winner and shift in version 1 when the weights change", async () => {
    const before = await totalsOf()

    await world.approvePhase(team, "04D", 10)
    await world.setLimit(team, "sensitivity_shift", "15")

    expect((await shown(SENSITIVITY_AND_GAPS)).worked.sameWinner).toBe("3 of 3")

    await changeWeights(20)
    await weigh(...CLOSE)

    expect((await shown(NORMALIZED_MCDA)).worked.winner).toBe(
      "ALT-03 Hybrid, 3.92"
    )
    expect((await shown(NORMALIZED_MCDA, "1")).worked.winner).toBe(
      "ALT-03 Hybrid, 4.51"
    )
    expect(await totalsOf("1")).toEqual(before)
    expect((await shown(SENSITIVITY_AND_GAPS, "1")).worked).toMatchObject({
      sameWinner: "3 of 3",
      robustness: "Robust winner",
    })
  })

  it("can be picked in chapter CH-05, which is marked when a weight changes", async () => {
    await world.approvePhase(team, "04D", 10)

    for (const workbook of ["04E", "04F", "04G", "04H"] as const) {
      const state = workbook === "04H" ? "open" : "approved"

      await database
        .insert(projectPhases)
        .values({
          projectId: team.id,
          workbook,
          state,
          openedAt: NOW,
          approvedAt: NOW,
        })
        .onConflictDoUpdate({
          target: [projectPhases.projectId, projectPhases.workbook],
          set: { state, approvedAt: NOW },
        })
    }

    const phases = await approvedWorkOf(database, {
      id: team.id,
      serviceTrack: "AC-RD",
    })

    const picks = [`${NORMALIZED_MCDA}:scores`, `${NORMALIZED_MCDA}:scoreChart`]

    const offered = phases
      .find(({ phase }) => phase.workbook === "04D")!
      .parts.map(({ code }) => code)

    expect(offered).toEqual(
      expect.arrayContaining([
        ...picks,
        `${SENSITIVITY_AND_GAPS}:scenarioScores`,
      ])
    )

    const toolId = "04H-CH-05"
    const input = { projectId: team.id, toolId }

    await world.save(team, team.kwaku, toolId, {
      sections: [
        {
          heading: "Results",
          text: "The hybrid dryer wins.",
          approved: picks.join(", "),
        },
      ],
    })

    const box = async () =>
      (await readChapterReview({ ctx: ctx(team.lecturer), input }))!

    await handOverChapter({ ctx: ctx(team.kwaku), input, now: at(30) })

    const waiting = await box()

    await approveChapter({
      ctx: ctx(team.lecturer),
      input: { ...input, hash: waiting.hash!, seen: waiting.review! },
      now: at(31),
    })
    expect(await box()).toMatchObject({ review: "approved", changedIn: [] })

    await changeWeights(40)
    await world.approvePhase(team, "04D", 42)

    const changed = await box()

    expect(changed.review).toBe("changed")
    expect(changed.changedIn.map(({ number }) => number)).toEqual([4])
  })
})
