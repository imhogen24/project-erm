import type { JsonObject } from "@imhogen/engine/db/schema"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { sampleCycles } from "@/scripts/db/seed-brief"
import { FORM } from "@/server/projects/testing"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  MASTER_SPEC,
  TRANSFORMATION,
} from "@/lib/tool-id"

import { startingValues } from "./starting-values"
import { BRIEF, createReviewWorld, refused, type Team } from "./testing"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const start = (toolId: string, actor = team.kwaku) =>
  startingValues(ctx(actor), { projectId: team.id, toolId })

const wrongOf = async (screen: string) =>
  (await world.view(team, team.kwaku)).screens.find(
    ({ toolId }) => toolId === screen
  )?.wrong

const withWeeks = (row: number, cell: JsonObject): JsonObject => ({
  cycles: z
    .array(z.record(z.string(), z.json()))
    .parse(sampleCycles.cycles)
    .map((each, index) => (index === row ? { ...each, ...cell } : each)),
})

describe("what a new screen starts with", () => {
  it("is the project form's problem statement on the design brief", async () => {
    expect(await start(DESIGN_BRIEF)).toEqual({
      problemStatement: FORM.problemStatement,
    })
  })

  it("is the weeks of the agreed calendar on the cycle plan", async () => {
    const { cycles } = z
      .object({
        cycles: z.array(
          z.object({ startWeek: z.number(), endWeek: z.number() })
        ),
      })
      .parse(await start(CYCLE_PLAN))

    expect(cycles).toHaveLength(5)
    expect(cycles[0]!.startWeek).toBe(1)
    // A calendar that is only proposed changes nothing.
    await world.propose(team.id, team.kwaku)
    expect(await start(CYCLE_PLAN)).toEqual({ cycles })
  })

  it("is nothing on any other, and stores nothing", async () => {
    expect(await start(MASTER_SPEC)).toEqual({})
    await start(DESIGN_BRIEF)
    expect(await world.records(team)).toEqual([])
  })

  it("leaves the project form as it is when the brief changes", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      problemStatement: "Another problem",
    })

    expect((await world.detailsOf(team.id)).problemStatement).toBe(
      FORM.problemStatement
    )
  })
})

describe("the weeks of the plan", () => {
  it.each<[string, number, JsonObject]>([
    ["ends before it starts", 4, { endWeek: 11 }],
    ["starts before the one above ends", 1, { startWeek: 1 }],
    ["has half a week", 0, { startWeek: 1.5 }],
  ])(
    "a cycle that %s is saved, counts as wrong, and stops the phase",
    async (_, row, cell) => {
      await world.complete(team)
      expect(await wrongOf(CYCLE_PLAN)).toBe(0)
      await world.signAll(team)
      await world.save(team, team.kwaku, CYCLE_PLAN, withWeeks(row, cell))

      expect(await wrongOf(CYCLE_PLAN)).toBe(1)
      expect(await refused(world.sign(team, team.kwaku, "PL"))).toBe(
        "This phase cannot be signed yet."
      )
      expect(await refused(world.submit(team, team.kwaku))).toBe(
        "This phase cannot be submitted yet."
      )
    }
  )

  it("count together with the answers that are still empty", async () => {
    await world.save(
      team,
      team.kwaku,
      CYCLE_PLAN,
      withWeeks(4, { endWeek: 11, leadRole: "" })
    )

    expect(await wrongOf(CYCLE_PLAN)).toBe(2)
  })
})

describe("the transformation process", () => {
  it("takes the primary objective from the design brief", async () => {
    await world.submitted(team)
    await world.approve(team, team.lecturer)

    expect(await start(TRANSFORMATION)).toEqual({
      primaryObjective: BRIEF.primaryObjective,
    })

    await world.save(team, team.kwaku, TRANSFORMATION, {
      stages: [{ name: "Load Tubers" }],
    })
    expect(
      (await getRecordScreen(database, team.kwaku, team.id, TRANSFORMATION))
        .record?.shown
    ).toMatchObject({
      stages: [{ id: "SID-01", name: "Load Tubers" }],
      primaryObjective: BRIEF.primaryObjective,
    })
    expect(
      await refused(
        world.save(team, team.kwaku, TRANSFORMATION, {
          stages: [{ id: "SID-01", name: "Load Tubers" }],
          primaryObjective: "Ours",
        })
      )
    ).not.toBe("it was not refused")
  })
})
