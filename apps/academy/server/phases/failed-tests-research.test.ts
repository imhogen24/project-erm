import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { whyNotLinked } from "./read-road"
import { refused, type Team } from "./testing"
import { createTestsWorld, on, rig, TARGET, WHY } from "./testing-failed-tests"

vi.setConfig({ testTimeout: 60_000 })

const world = createTestsWorld("04G")

const { database, page } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

// The same steps as in 02F, with a gate of its own.
it("a proof of concept whose trial fails gets a thesis-only pass, and a full one after the repair", async () => {
  const linked = () =>
    whyNotLinked(database, { id: team.id, serviceTrack: "AC-RD" })

  const listed = async () =>
    (await page("04H")).limitations.flatMap(({ phase, tests }) =>
      tests.map(({ id, why }) => [phase.workbook, id, why])
    )

  await world.fill(rig("Fail", "Fail"))
  await world.tickAll()
  expect(await refused(world.askPass(on("2026-12-13")))).toBe(
    "A thesis-only pass is possible from 14 Dec 2026."
  )
  expect(await refused(world.askPass())).toBe("R-1 must pass first.")

  await world.fill(rig("Fail"))
  expect(await refused(world.askPass())).toBe("Explain TR-01 first.")
  await world.explain("TR-01")
  await world.signEach()
  expect(await refused(world.submitFull())).toBe(
    "This phase cannot be submitted yet."
  )
  await world.askPass()
  expect(await refused(world.approveFull())).toBe(
    "This phase cannot be approved: R-2 The trial did not pass."
  )
  await world.pass()

  expect((await page()).state).toBe("approved_thesis_only")
  expect(await world.statesNow(["04H"])).toEqual({ "04H": "open" })
  expect(await listed()).toEqual([["04G", "TR-01", WHY]])
  expect(await linked()).toBeDefined()

  await world.reopenAt(20)
  await world.fill(rig("Pass"))
  await world.tickAll()
  await world.signEach()
  await world.submitFull(on(TARGET, 30))
  await world.approveFull(on(TARGET, 40))

  expect((await page()).state).toBe("approved")
  expect(await listed()).toEqual([])
  expect(await linked()).toBeUndefined()
})
