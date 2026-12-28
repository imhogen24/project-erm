import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { DOE_PLAN } from "@/lib/tool-id"
import { readShownScreen } from "@/server/phases/shown-screen"
import { refused, type Team } from "@/server/phases/testing"

import { readTestPlan } from "./read-plan"
import { createPlanWorld } from "./testing-plan"

// Each test starts after a phase went through the app.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPlanWorld()

const { ask, approveIt, stands, target } = world

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

it("gives the hash of the answers the page shows, not of a save since", async () => {
  await ask()

  const at = { ctx: ctx(team.lecturer), input: { projectId: team.id } }

  const page = await readShownScreen({
    ...at,
    input: { ...at.input, toolId: DOE_PLAN },
  })

  if (!page || page.version) {
    throw new Error("The plan is not shown")
  }

  const shown = { payload: page.screen.record?.payload }
  const boxOf = () => readTestPlan({ ...at, input: { ...at.input, shown } })
  const before = await boxOf()

  expect(before).toMatchObject({ state: "waiting" })
  expect(before.hash).toBe((await world.box()).hash)

  await target(11)
  await ask()

  const old = await boxOf()

  expect(old.hash).toBe(before.hash)
  expect(old.hash).not.toBe((await world.box()).hash)
  expect(await refused(approveIt({ hash: old.hash }))).toBe(
    "The plan changed. Reload the page."
  )
})

it("is approved by the sample's helper when it waits already", async () => {
  await ask()
  await world.test("Supported")
  expect(await stands()).toBe("approved")
  expect(await world.reviews()).toHaveLength(1)
})
