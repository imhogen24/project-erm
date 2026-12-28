import type { JsonObject } from "@imhogen/engine/db/schema"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import { ANALYSIS_AND_NCR, RAW_TEST_DATA } from "@/lib/tool-id"
import { without, withNumber, withoutRow, withRow } from "@/samples/test-data"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { createPlanWorld } from "@/server/test-plan/testing-plan"
import { readThesis } from "@/server/thesis/read-thesis"

import { readKeptScreen } from "./read-version"
import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { at } from "./testing-marks"

// Each test starts after a phase went through the app.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPlanWorld()

const { database, ctx } = world

let team: Team

const tested = world.once(async () => {
  const made = await world.begin()

  await world.test("Supported")

  return made
})

beforeEach(async () => {
  await world.begin()
  team = await tested()
})

afterAll(async () => {
  await database.pool.end()
})

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const moisture = (value: number) =>
  edit(RAW_TEST_DATA, (payload) =>
    withNumber(payload, "measured", "VAR-02", "RUN-08", value)
  )

const shown = async (actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId: ANALYSIS_AND_NCR },
  }))!

const page = (actor = team.kwaku) => world.view(team, actor, "04F")

const problemsNow = async () =>
  Object.fromEntries(
    (await page()).checks.map(({ id, problem }) => [id, problem])
  )

describe("the submission", () => {
  it("is possible with an idea that the tests disprove, and leaves the supervisor both ways on", async () => {
    await moisture(12.3)
    await world.hand("04F", 20)

    const { state, checks, result, may } = await page(team.lecturer)

    expect(state).toBe("in_review")
    expect(checks.find(({ id }) => id === "CHK-06")).toMatchObject({
      found: "3 of 4 supported",
      note: "Refuted: EXP-01. Idea disproved.",
    })
    expect(result).toMatchObject({ found: "Refuted: EXP-01" })
    expect(may.approve).toBe(true)
    expect(may.openThesisOnly).toBeDefined()
  })

  it("offers no thesis-only pass with every hypothesis supported", async () => {
    await world.hand("04F", 20)

    const { may } = await page(team.lecturer)

    expect(may.approve).toBe(true)
    expect(may.openThesisOnly).toBeUndefined()
  })

  it("waits for a verdict on every hypothesis", async () => {
    await edit(RAW_TEST_DATA, (payload) =>
      ["RUN-06", "RUN-08", "RUN-09"].reduce(
        (held, id) =>
          withRow(held, "log", id, { status: "Excluded", why: "Feeder" }),
        payload
      )
    )
    expect((await problemsNow())["CHK-06"]).toBe(
      "No verdict yet: EXP-01, EXP-03."
    )
    expect(await refused(world.hand("04F", 20))).not.toBe("it was not refused")
    expect((await page()).state).toBe("open")
  })

  it("waits for the plots, the conclusion and a deviation that names what is there", async () => {
    const wrongNow = async () =>
      (await page()).screens.find(({ toolId }) => toolId === ANALYSIS_AND_NCR)!
        .wrong

    expect(await wrongNow()).toBe(0)

    const changes: ((payload: JsonObject) => JsonObject)[] = [
      (payload) => without(payload, "plots"),
      (payload) => without(payload, "conclusion"),
      (payload) => without(payload, "anyDeviation"),
      (payload) => ({ ...payload, anyDeviation: "No" }),
    ]

    for (const change of changes) {
      let held: JsonObject = {}

      await edit(ANALYSIS_AND_NCR, (payload) => {
        held = payload

        return change(payload)
      })
      expect(await wrongNow(), String(change)).toBeGreaterThan(0)
      await edit(ANALYSIS_AND_NCR, () => held)
      expect(await wrongNow()).toBe(0)
    }

    expect(await refused(world.hand("04F", 20))).toBe("it was not refused")
    await world.sendBack(team, team.lecturer, "Again", at(21), "04F")
    await edit(ANALYSIS_AND_NCR, (payload) =>
      withRow(payload, "ncrs", "NCR-01", { affected: "RUN-99" })
    )
    expect(await wrongNow()).toBeGreaterThan(0)
    expect((await problemsNow())["CHK-07"]).toBe("Not complete yet: NCR-01.")
    await edit(ANALYSIS_AND_NCR, (payload) => ({ ...payload, ncrs: [] }))
    expect(await wrongNow()).toBeGreaterThan(0)
    expect((await problemsNow())["CHK-07"]).toBe("Add the deviation below.")
  })
})

it("never gives the ID of a removed deviation again", async () => {
  await edit(ANALYSIS_AND_NCR, (payload) =>
    withoutRow(payload, "ncrs", "NCR-03")
  )

  const { payload } = await edit(ANALYSIS_AND_NCR, (held) => ({
    ...held,
    ncrs: [...tableOf(held, "ncrs"), { deviation: "Fan stopped" }],
  }))

  expect(tableOf(payload, "ncrs").map(({ id }) => id)).toEqual([
    "NCR-01",
    "NCR-02",
    "NCR-04",
  ])
})

it("is only read by the supervisor, who sees the same verdicts", async () => {
  const theirs = await shown(team.lecturer)

  if (theirs.version) {
    throw new Error("An earlier version is shown")
  }

  expect(theirs.screen.can.write).toBe(false)
  expect(theirs.worked).toEqual((await shown()).worked)
  expect(
    await refused(
      world.edit(team, team.lecturer, ANALYSIS_AND_NCR, (payload) => ({
        ...payload,
        conclusion: "Mine",
      }))
    )
  ).not.toBe("it was not refused")
})

it("takes no verdict that somebody sends", async () => {
  expect(
    await refused(
      edit(ANALYSIS_AND_NCR, (held) => ({ ...held, outcome: "Idea disproved" }))
    )
  ).toContain("Filled in by the system")
  expect((await shown()).worked).toMatchObject({ outcome: "Idea supported" })
})

it("keeps the verdicts, the outcome and the summary of version 1 when a measurement changes", async () => {
  await world.hand("04F", 20)
  await world.approveAt(21, "04F")

  const workedKeys = [
    "verdicts",
    "supported",
    "outcome",
    "effects",
    "ncrsClosed",
    "summary",
  ]

  const parts = (worked: JsonObject) =>
    Object.fromEntries(workedKeys.map((key) => [key, worked[key]]))

  const before = parts((await shown()).worked)

  await world.reopenAt(22, "04F")
  await moisture(12.3)

  const now = (await shown()).worked

  const then = await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId: ANALYSIS_AND_NCR, version: "1" },
  })

  expect(now).toMatchObject({ supported: "3 of 4", outcome: "Idea disproved" })
  expect(before).toMatchObject({
    supported: "4 of 4",
    outcome: "Idea supported",
  })
  expect(parts(then!.worked)).toEqual(before)
  expect(
    (
      await readKeptScreen({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: ANALYSIS_AND_NCR, version: "1" },
      })
    ).around.records[RAW_TEST_DATA]
  ).toBeDefined()
})

it("has the worked-out values in the PDF and in Export data", async () => {
  const input = {
    recordId: (await currentRecordId(database, team.id, ANALYSIS_AND_NCR))!,
  }

  const printed = JSON.stringify(
    await screenContent({ ctx: ctx(team.kwaku), input })
  )

  const { data } = await screenDataOf({ ctx: ctx(team.kwaku), input })
  const exported = JSON.stringify(data)

  for (const text of [
    "11.70 % WB",
    "Supported",
    "Idea supported",
    "-2.55",
    "3 of 3",
    "Highest 3.24%",
  ]) {
    expect(printed).toContain(text)
    expect(exported).toContain(text)
  }
})

it("is among the limitations of the thesis after a thesis-only pass", async () => {
  await moisture(12.3)
  await world.hand("04F", 20)
  await world.thesisOnly(21, { workbook: "04F", usedUp: [] })

  const { limitations } = await readThesis({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id },
  })

  expect(limitations).toMatchObject({
    results: [{ key: "disproved", result: "Tests disprove the idea" }],
    skipped: [{ number: 7 }],
  })
  expect((await world.view(team, team.kwaku, "04H")).state).toBe("open")
})

it("does not change once the phase is approved", async () => {
  await world.hand("04F", 20)
  await world.approveAt(21, "04F")
  expect(await refused(moisture(12.3))).not.toBe("it was not refused")
  expect((await shown()).worked.outcome).toBe("Idea supported")
})
