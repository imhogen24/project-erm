import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { toolRecords } from "@/db/schema"

import { openMarksOf } from "./read-marks"
import { refused, type Team } from "./testing"
import {
  BASIS,
  createResearchWorld,
  FEASIBLE,
  NOT_FEASIBLE,
} from "./testing-research"

// Each test takes a project through several approvals, which is slow while other files
// run too.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const world = createResearchWorld()

const { database, page, states, thesisOnly } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const SKIPPED = "This phase was skipped."

const titles = async (person: string) =>
  (await world.bellOf(person)).map(({ title }) => title)

// A second screen of P6 that uses a field of P5. No permission names it, so nobody
// can save it.
registerTool(
  defineTool({
    id: "X6",
    name: "Test plan",
    workbook: "04F",
    tier: "both",
    fields: [
      {
        key: "basis",
        label: "Basis",
        type: "longText",
        inherited: { tool: "04E-P5.4", field: "basis" },
      },
    ],
  })
)

describe("marks on a skipped phase", () => {
  const NEW_BASIS = "Nine drying runs."

  beforeEach(async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await database
      .insert(toolRecords)
      .values({ projectId: team.id, toolId: "X6", payload: {} })
    await world.reopenAt(10)
    await world.say(NOT_FEASIBLE)
    await world.hand("04E", 12)
    await thesisOnly(13)
    await world.quiet()
  })

  const TITLE = "P6 used data that changed in P5"

  it("show and count once it opens again, and the team and the supervisor are told", async () => {
    await world.changeP5(FEASIBLE, 20, NEW_BASIS)

    expect((await states())["04F"]).toBe("open")
    expect((await page("04F")).marks.open).toMatchObject([
      {
        status: "to_check",
        changedIn: { phase: { number: 5 }, version: 3 },
        changes: [
          {
            label: "Justification / Mandatory Exit Conditions",
            values: { was: BASIS, now: NEW_BASIS },
          },
        ],
      },
    ])
    expect((await page("04F")).held).toEqual([
      "Data from P5 changed. Say what you checked first.",
    ])

    for (const person of [team.kwaku, team.esi, team.abena, team.lecturer]) {
      expect(
        (await titles(person)).filter((title) => title === TITLE)
      ).toHaveLength(1)
    }

    expect(world.transport().sent.at(-1)!.text).toContain(
      "P6 used data that changed."
    )
  })

  it("show nowhere, tell nobody and do not stop the thesis while it stays skipped", async () => {
    await world.reopenAt(20)
    await world.say(NOT_FEASIBLE, NEW_BASIS)
    await world.hand("04E", 22)
    await thesisOnly(23)

    // It is kept all the same.
    const [mark] = await world.marks(team)

    expect(mark).toMatchObject({ workbook: "04F", closedAt: null })
    expect((await page("04F")).marks).toEqual({ open: [], closed: [] })
    expect(await openMarksOf(database, team.id)).toEqual([])
    expect((await page("04H")).held).toEqual([])
    expect(world.transport().sent.at(-1)!.text).not.toContain("used data")
    expect(await refused(world.answerMark(team, team.kwaku))).toBe(SKIPPED)

    for (const person of [team.kwaku, team.lecturer]) {
      expect(await titles(person)).not.toContain(TITLE)
    }

    // Once P6 opens, the old mark is told of too, though this change made none.
    await world.quiet()
    await world.changeP5(FEASIBLE, 30, NEW_BASIS)
    expect((await page("04F")).marks.open).toHaveLength(1)

    for (const person of [team.kwaku, team.lecturer]) {
      expect(await titles(person)).toContain(TITLE)
    }
  })
})
