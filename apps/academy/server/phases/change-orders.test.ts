import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { samplePartsDrawing } from "@/samples/parts"
import { sampleTestsOfSheet } from "@/samples/prototype"

import { refused, type Team } from "./testing"
import { createTestsWorld, on, TARGET } from "./testing-failed-tests"

vi.setConfig({ testTimeout: 60_000 })

const world = createTestsWorld()

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

const sheet: JsonObject = {
  ...sampleTestsOfSheet,
  testPhotos: samplePartsDrawing,
}

const edit = (table: string, id: string, cells: JsonObject) =>
  world.edit(team, team.kwaku, TEST_VS_SPEC, (payload) => ({
    ...payload,
    [table]: tableOf(payload, table).map((row) =>
      row.id === id ? { ...row, ...cells } : row
    ),
  }))

const order = (id: string, cells: JsonObject) => edit("changeOrders", id, cells)

const problemsNow = async () =>
  (await world.page()).checks.flatMap(({ id, problem }) =>
    problem ? [[id, problem]] : []
  )

const wrongNow = async () =>
  (await world.page()).screens.find(({ toolId }) => toolId === TEST_VS_SPEC)!
    .wrong

describe("a thesis-only pass with change orders", () => {
  beforeEach(async () => {
    await world.prepare(sheet)
  })

  it("goes on while the one of the failed test is open", async () => {
    expect(await problemsNow()).toEqual([
      ["G-6.8", "Not passed: TST-06."],
      ["G-6.9", "Not closed: ECO-P6-01."],
    ])
    await world.signEach()
    await world.askPass()
    await world.pass()
    expect((await world.page()).state).toBe("approved_thesis_only")
    expect(
      (await world.page("02G")).limitations.flatMap(({ tests }) =>
        tests.map(({ id }) => id)
      )
    ).toEqual(["TST-06"])
  })

  it.each<[string, string, JsonObject]>([
    ["a deviation", "ECO-P6-02", { status: "Open" }],
    ["a safety test", "ECO-P6-01", { links: "TST-04" }],
    ["a failed test and a deviation", "ECO-P6-01", { links: "TST-06, DEV-02" }],
  ])("is refused while one about %s is open", async (_, id, cells) => {
    await order(id, cells)
    expect(await refused(world.signAs("PL"))).toBe(
      "This phase cannot be signed yet."
    )
    expect(await refused(world.askPass())).toBe("G-6.10 must pass first.")
    expect(await world.phaseState(team, "02F")).toBe("open")
  })
})

describe("a full pass", () => {
  it("needs the repaired test and its change order closed", async () => {
    await world.fill(sheet)
    await world.tickAll()
    await edit("tests", "TST-06", { measured: 0 })
    expect(await problemsNow()).toEqual([["G-6.10", "Not closed: ECO-P6-01."]])
    expect(await refused(world.submitFull())).toBe(
      "This phase cannot be submitted yet."
    )

    await order("ECO-P6-01", { testedAgain: "Yes", status: "Closed" })
    expect(await problemsNow()).toEqual([])
    await world.signEach()
    await world.submitFull()
    await world.approveFull(on(TARGET, 20))
    expect(await world.statesNow(["02F", "02G"])).toEqual({
      "02F": "approved",
      "02G": "open",
    })
  })

  it("needs no change order from a team with no deviation and no failed test", async () => {
    await world.edit(team, team.kwaku, TEST_VS_SPEC, (payload) => ({
      ...payload,
      changeOrders: [],
    }))
    await world.edit(team, team.kwaku, BUILD_SAFETY, (payload) => ({
      ...payload,
      differs: "No",
      deviations: [],
    }))
    await world.tickAll()
    await world.signEach()
    await world.submitFull()
    expect(await world.phaseState(team, "02F")).toBe("in_review")
  })
})

describe("saving", () => {
  it("keeps a change order that is not finished or closed too early, and counts what is wrong", async () => {
    await world.fill(sheet)
    await order("ECO-P6-01", { status: "Closed" })
    expect(await wrongNow()).toBe(1)
    await order("ECO-P6-01", { status: "Open" })
    expect(await wrongNow()).toBe(0)
  })

  it("takes change orders while the machine is on hold", async () => {
    await world.edit(team, team.kwaku, PROTO_KIT, (payload) => ({
      ...payload,
      steps: tableOf(payload, "steps").map((row) =>
        row.id === "TRV-06" ? { ...row, status: "In Progress" } : row
      ),
    }))
    await world.edit(team, team.kwaku, TEST_VS_SPEC, (payload) => ({
      ...payload,
      changeOrders: [
        ...tableOf(payload, "changeOrders").slice(1),
        { change: "Weld the lip", links: "TST-06" },
      ],
    }))

    // The number of a removed row is never given again.
    const kept = (await world.records(team)).find(
      ({ toolId }) => toolId === TEST_VS_SPEC
    )!

    expect(tableOf(kept.payload, "changeOrders").map(({ id }) => id)).toEqual([
      "ECO-P6-02",
      "ECO-P6-03",
    ])
  })

  it("marks a change order whose deviation was removed", async () => {
    expect(await wrongNow()).toBe(0)
    await world.edit(team, team.kwaku, BUILD_SAFETY, (payload) => ({
      ...payload,
      deviations: tableOf(payload, "deviations").filter(
        ({ id }) => id !== "DEV-02"
      ),
    }))
    expect(await wrongNow()).toBe(1)
  })
})
