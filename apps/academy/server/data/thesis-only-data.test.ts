import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import type { Team } from "@/server/phases/testing"
import {
  createResearchWorld,
  FEASIBLE,
  NOT_FEASIBLE,
} from "@/server/phases/testing-research"

import { screenDataOf } from "./screen-data"

// Each test takes a project through several approvals, which is slow while other files
// run too.
vi.setConfig({ testTimeout: 30_000 })

const world = createResearchWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

async function dataOf(toolId: string, version?: string) {
  const recordId = (await currentRecordId(database, team.id, toolId))!

  const { data } = await screenDataOf({
    ctx: ctx(team.kwaku),
    input: { recordId, ...(version !== undefined && { version }) },
  })

  return data
}

const phaseOf = async (toolId: string, version?: string) => {
  const {
    state,
    version: number,
    thesis_only,
  } = (await dataOf(toolId, version)).phase

  return [state, number, thesis_only]
}

it("says thesis only of the answers that were approved so, now and later", async () => {
  await world.submitP5(NOT_FEASIBLE)
  await world.thesisOnly(2)
  expect(await phaseOf("04E-P5.4")).toEqual(["approved", 1, true])

  await world.reopenAt(5)
  expect(await phaseOf("04E-P5.4")).toEqual(["open", null, false])
  expect(await phaseOf("04E-P5.4", "1")).toEqual(["approved", 1, true])

  await world.submitP5(FEASIBLE, 8)
  expect(await phaseOf("04E-P5.4")).toEqual(["in_review", null, false])

  await world.approveAt(9)
  expect(await phaseOf("04E-P5.4")).toEqual(["approved", 2, false])
  expect(await phaseOf("04E-P5.4", "1")).toEqual(["approved", 1, true])
})

it("gives a screen that was started and then skipped, with what it held", async () => {
  await world.submitP5(FEASIBLE)
  await world.approveAt(2)
  await world.test("Supported")

  const held = await dataOf("04F-P6.4")

  expect(await phaseOf("04F-P6.4")).toEqual(["open", null, false])

  await world.reopenAt(3)
  await world.submitP5(NOT_FEASIBLE, 5)
  await world.thesisOnly(6)

  const skipped = await dataOf("04F-P6.4")

  expect(await phaseOf("04F-P6.4")).toEqual(["skipped", null, false])
  expect(skipped.payload).toMatchObject({ anyDeviation: "Yes" })
  expect(skipped.worked_out).toMatchObject({ outcome: "Idea supported" })
  expect(skipped.sha256_hash).toBe(held.sha256_hash)
})

it("still says skipped once the phase is on the road again and waits", async () => {
  await world.submitP5(FEASIBLE)
  await world.approveAt(2)
  await world.test("Supported")
  await world.putPhase("04F", "skipped", 3)

  expect(await phaseOf("04F-P6.4")).toEqual(["skipped", null, false])
})
