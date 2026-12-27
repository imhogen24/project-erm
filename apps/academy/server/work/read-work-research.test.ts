import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { countWork, cycleCounts, type WorkRow } from "@/lib/project-work"
import { cycleOf } from "@/lib/work-cycles"
import type { Team } from "@/server/phases/testing"
import {
  createResearchWorld,
  NOT_FEASIBLE,
} from "@/server/phases/testing-research"

import { readProjectWork } from "./read-work"

vi.setConfig({ testTimeout: 40_000 })

const world = createResearchWorld()

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

const read = () =>
  readProjectWork({
    ctx: world.ctx(team.kwaku),
    input: { projectId: team.id },
    now: new Date("2028-01-01T09:00:00Z"),
  })

const ofPhase = (rows: readonly WorkRow[], number: number) =>
  rows.filter(({ phase }) => phase?.number === number)

it("plans nothing of the phases a thesis-only pass skipped", async () => {
  const before = await read()
  const chapters = ofPhase(before.rows, 8).length

  expect(ofPhase(before.rows, 6)[0]?.state).toEqual({
    of: "phase",
    state: "not_open",
  })

  await world.submitP5(NOT_FEASIBLE)
  await world.thesisOnly()

  const { rows, semester } = await read()

  for (const number of [6, 7]) {
    const skipped = ofPhase(rows, number)

    expect(skipped.length).toBeGreaterThan(0)

    for (const row of skipped) {
      expect(row).toMatchObject({
        state: { of: "phase", state: "skipped" },
        progress: "neither",
        isLate: false,
      })
    }

    const { gate } = skipped[0]!.phase!

    expect(
      cycleCounts(rows, semester!, cycleOf(semester!, skipped[0]!.due!)).phases
    ).not.toContain(`P${number} (${gate})`)
  }

  // The last phase is open now, without the chapters about the skipped ones.
  const last = ofPhase(rows, 8)

  expect(last.length).toBeLessThan(chapters)
  expect(countWork(last).toDo).toBe(last.length)
  // An approval for the thesis only counts as finished too.
  expect(rows.find(({ key }) => key === "RG-5")).toMatchObject({
    state: { of: "phase", state: "approved_thesis_only" },
    progress: "finished",
  })
})
