import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { DOE_PLAN } from "@/lib/tool-id"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import type { Team } from "@/server/phases/testing"

import { createPlanWorld } from "./testing-plan"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPlanWorld()

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

const asked = async () => ({
  ctx: world.ctx(team.kwaku),
  input: {
    recordId: (await currentRecordId(world.database, team.id, DOE_PLAN))!,
  },
})

it("prints what the app works out of the plan, with the levels of each run", async () => {
  const { content } = await screenContent(await asked())
  const printed = JSON.stringify(content.sections)

  for (const text of [
    "Factorial (- + -)",
    "Center Point (0 0 0)",
    "8 of 8",
    "Heat input (MJ/hr)",
  ]) {
    expect(printed).toContain(text)
  }

  const levels = content.sections.find(
    (section) => section.kind === "table" && section.title === "Factor levels"
  )

  expect(levels?.kind === "table" && levels.rows[0]).toEqual([
    "RUN-01",
    "130",
    "1150",
    "30",
  ])
})

it("has the same in the data", async () => {
  const { data } = await screenDataOf(await asked())
  const held = JSON.stringify(data)

  expect(held).toContain("Factorial (- + -)")
  expect(held).toContain('"plannedRuns":"10"')
  expect(held).toContain('"totalReplicates":"22"')
  expect(held).toContain('"combinationsCovered":"8 of 8"')
})
