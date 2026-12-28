import type { JsonObject } from "@imhogen/engine/db/schema"
import { itemGridOf, itemGridWorkedOf } from "@imhogen/engine/fields/item-grid"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  ANALYSIS_AND_NCR,
  DOE_PLAN,
  INSTRUMENT_LOG,
  PRE_TEST,
  RAW_TEST_DATA,
} from "@/lib/tool-id"
import { without, withNumber, withoutRow, withRow } from "@/samples/test-data"
import { sampleTestData } from "@/scripts/db/seed-experiments"
import { createPlanWorld } from "@/server/test-plan/testing-plan"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"

// Each test starts after a phase went through the app.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const NOT_CLEARED = "Testing is not cleared. Finish P6.1 and P6.2 first."

const world = createPlanWorld()

const { database, ctx } = world

let team: Team

// The three screens filled in, with the plan approved and testing cleared.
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

const dataNow = async () =>
  (await world.records(team)).find(({ toolId }) => toolId === RAW_TEST_DATA)!
    .payload

const checksNow = async () => {
  const { checks } = await world.view(team, team.kwaku, "04F")

  return Object.fromEntries(
    checks.map(({ id, found, problem }) => [id, [found, problem]])
  )
}

const shown = async (toolId: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId },
  }))!

const answerPre03 = (cleared: "Yes" | "No") =>
  edit(PRE_TEST, (payload) => withRow(payload, "checks", "PRE-03", { cleared }))

const inRun = (id: string, cells: JsonObject) =>
  edit(RAW_TEST_DATA, (payload) => withRow(payload, "log", id, cells))

it("passes its three checks with the sample, and keeps what was typed", async () => {
  expect(await checksNow()).toMatchObject({
    "CHK-02": ["Approved", undefined],
    "CHK-03": ["5 of 5", undefined],
    "CHK-04": ["3.24%", undefined],
    "CHK-05": ["10 of 10 valid", undefined],
  })
  expect(
    (await world.view(team, team.kwaku, "04F")).screens.map(
      ({ toolId, wrong }) => [toolId, wrong]
    )
  ).toEqual([
    [DOE_PLAN, 0],
    [PRE_TEST, 0],
    [RAW_TEST_DATA, 0],
    [ANALYSIS_AND_NCR, 0],
  ])

  const { worked } = await shown(RAW_TEST_DATA)

  expect(worked).toMatchObject({
    testing: "Cleared for testing",
    validRuns: "10 of 10",
  })
  expect(
    itemGridWorkedOf(worked.derivedWorked).cells["CAL-01"]!["RUN-01"]
  ).toEqual({ value: "367.845" })
})

describe("the lock of the test data", () => {
  it("refuses every change while a check is on hold, and keeps nothing of it", async () => {
    await answerPre03("No")

    const before = await dataNow()

    const changes: ((payload: JsonObject) => JsonObject)[] = [
      (payload) => withRow(payload, "log", "RUN-01", { ambient: 30 }),
      (payload) => withRow(payload, "log", "RUN-01", { instruments: "INS-01" }),
      (payload) =>
        withRow(payload, "log", "RUN-01", { status: "Excluded", why: "Odd" }),
      (payload) => withoutRow(payload, "log", "RUN-10"),
      (payload) => withNumber(payload, "reached", "FAC-01", "RUN-01", 131),
      (payload) => withNumber(payload, "measured", "VAR-02", "RUN-01", 12),
      (payload) => withNumber(payload, "measured", "VAR-02", "RUN-01"),
      (payload) => without(payload, "measured"),
    ]

    for (const change of changes) {
      expect(await refused(edit(RAW_TEST_DATA, change))).toBe(NOT_CLEARED)
    }

    expect(await dataNow()).toEqual(before)
    // The same answers are no change.
    await edit(RAW_TEST_DATA, (payload) => payload)

    expect(await checksNow()).toMatchObject({
      "CHK-03": ["4 of 5", "Not cleared: PRE-03."],
      "CHK-05": ["10 of 10 valid", undefined],
    })
    expect((await shown(RAW_TEST_DATA)).worked).toMatchObject({
      testing: "Hold test execution. Not cleared: PRE-03.",
      testingLock: NOT_CLEARED,
    })

    await answerPre03("Yes")
    await inRun("RUN-01", { ambient: 30 })
    expect(tableOf(await dataNow(), "log")[0]).toMatchObject({ ambient: 30 })
  })

  it("holds until a changed plan is approved again", async () => {
    await world.target(11)
    expect(await refused(inRun("RUN-01", { ambient: 30 }))).toBe(NOT_CLEARED)
    expect((await shown(RAW_TEST_DATA)).worked.testing).toBe(
      "Hold test execution. The test plan changed after it was approved. Ask for approval again."
    )

    await world.ask()
    expect(await refused(inRun("RUN-01", { ambient: 30 }))).toBe(NOT_CLEARED)
    await world.approveIt()
    await inRun("RUN-01", { ambient: 30 })
  })

  it("holds from a calibration that ran out before the day of the check", async () => {
    await edit(PRE_TEST, (payload) =>
      withRow(payload, "checks", "PRE-02", { checkedOn: "2026-09-30" })
    )
    expect((await checksNow())["CHK-03"]).toEqual([
      "4 of 5",
      "Not cleared: PRE-02.",
    ])
    expect(await refused(inRun("RUN-01", { ambient: 30 }))).toBe(NOT_CLEARED)
  })

  it("refuses a first save with data in it, and takes one with none", async () => {
    // Its plan is not approved, and nothing was saved on the screens after it.
    team = await world.begin()

    expect(
      await refused(world.save(team, team.kwaku, RAW_TEST_DATA, sampleTestData))
    ).toBe(NOT_CLEARED)
    expect(
      (await world.records(team)).map(({ toolId }) => toolId)
    ).not.toContain(RAW_TEST_DATA)

    await world.save(team, team.kwaku, RAW_TEST_DATA, {
      log: tableOf(sampleTestData, "log").map(({ id }) => ({ id: id! })),
    })
  })

  it("counts a check that is saved at the same moment", async () => {
    // The save of the data holds the record of the checks before it reads them, so it waits
    // for one that is being saved. Whichever is first, no data is taken after the hold.
    const [, typed] = await Promise.all([
      answerPre03("No"),
      refused(inRun("RUN-01", { ambient: 30 })),
    ])

    const { ambient } = tableOf(await dataNow(), "log")[0]!

    expect(ambient).toBe(typed === NOT_CLEARED ? 29 : 30)
    expect(await refused(inRun("RUN-01", { ambient: 31 }))).toBe(NOT_CLEARED)
  })
})

describe("a planned row with test data", () => {
  const remove = (table: string, id: string) =>
    edit(DOE_PLAN, (payload) => withoutRow(payload, table, id))

  it("cannot be removed from the plan", async () => {
    expect(await refused(remove("runs", "RUN-03"))).toBe(
      "RUN-03 has test data. Keep it, and mark it Excluded on P6.3."
    )
    expect(await refused(remove("factors", "FAC-02"))).toBe(
      "FAC-02 has test data, so it cannot be removed."
    )
    expect(await refused(remove("measures", "VAR-03"))).toBe(
      "VAR-03 has test data, so it cannot be removed."
    )
    expect(await world.stands()).toBe("approved")
  })

  it("can be once it has none, and an added one always can", async () => {
    await edit(RAW_TEST_DATA, (payload) =>
      ["FAC-01", "FAC-02", "FAC-03"].reduce(
        (held, item) => withNumber(held, "reached", item, "RUN-03"),
        ["VAR-01", "VAR-02", "VAR-03", "VAR-04"].reduce(
          (held, item) => withNumber(held, "measured", item, "RUN-03"),
          withoutRow(payload, "log", "RUN-03")
        )
      )
    )
    await remove("runs", "RUN-03")
    expect(await world.stands()).toBe("changed")
    expect((await checksNow())["CHK-05"]).toEqual(["9 of 9 valid", undefined])
  })

  it("is kept by one answer in the log alone", async () => {
    await world.save(team, team.kwaku, RAW_TEST_DATA, {
      log: [{ id: "RUN-03", ambient: 29 }],
    })
    expect(await refused(remove("runs", "RUN-03"))).toContain("RUN-03 has")
    await remove("runs", "RUN-04")
    await remove("measures", "VAR-03")
  })
})

describe("a factor or a measure that is not in the plan", () => {
  it.each([
    ["reached", "FAC-09"],
    ["measured", "VAR-09"],
  ])("takes no data under %s", async (table, id) => {
    const before = await dataNow()

    // RUN-01 has data already, so only the factor or the measure is new.
    expect(
      await refused(
        edit(RAW_TEST_DATA, (payload) =>
          withNumber(payload, table, id, "RUN-01", 12)
        )
      )
    ).toBe(`${id} is no longer in the test plan. Reload the page.`)
    expect(await dataNow()).toEqual(before)
  })
})

describe("a run that a teammate takes off the plan", () => {
  // One run more than the plan that is approved, with the data of the others.
  const withRun11 = (payload: JsonObject): JsonObject => ({
    ...payload,
    log: [...tableOf(payload, "log"), { id: "RUN-11", ambient: 29 }],
  })

  const GONE = "RUN-11 is no longer in the test plan. Reload the page."

  const planned = async () =>
    tableOf(
      (await world.records(team)).find(({ toolId }) => toolId === DOE_PLAN)!
        .payload,
      "runs"
    ).map(({ id }) => id)

  const add = async () => {
    await edit(DOE_PLAN, (payload) => {
      const grid = itemGridOf(payload.levels)

      return {
        ...payload,
        runs: [...tableOf(payload, "runs"), { replicates: 2 }],
        levels: {
          ...grid,
          cells: Object.fromEntries(
            Object.entries(grid.cells).map(([factor, byRun]) => [
              factor,
              { ...byRun, "#10": byRun["RUN-01"]! },
            ])
          ),
        },
      }
    })
    expect(await planned()).toContain("RUN-11")
    await world.ask()
    await world.approveIt()
    expect(await world.stands()).toBe("approved")
  }

  const remove = () =>
    edit(DOE_PLAN, (payload) => withoutRow(payload, "runs", "RUN-11"))

  it("takes no data any more, though the plan is approved as it was before", async () => {
    await add()
    await remove()
    expect(await world.stands()).toBe("approved")

    const before = await dataNow()

    expect(await refused(edit(RAW_TEST_DATA, withRun11))).toBe(GONE)
    expect(await dataNow()).toEqual(before)
    // The runs that are left are typed as always.
    await inRun("RUN-01", { ambient: 30 })
  })

  it("keeps either the run or the refusal when both are saved at one moment", async () => {
    await add()

    const [removed, typed] = await Promise.all([
      refused(remove()),
      refused(edit(RAW_TEST_DATA, withRun11)),
    ])

    // Never both saved: that would leave data of a run that is gone.
    expect([[removed, typed], (await planned()).includes("RUN-11")]).toEqual(
      typed === GONE
        ? [["it was not refused", GONE], false]
        : [
            [
              "RUN-11 has test data. Keep it, and mark it Excluded on P6.3.",
              "it was not refused",
            ],
            true,
          ]
    )
  })
})

it("is only read by the supervisor, who sees the same numbers", async () => {
  for (const toolId of [PRE_TEST, RAW_TEST_DATA]) {
    const page = await shown(toolId, team.lecturer)

    if (page.version) {
      throw new Error("An earlier version is shown")
    }

    const { screen, worked } = page

    expect(screen.can.write).toBe(false)
    expect(worked).toEqual((await shown(toolId)).worked)
  }

  expect(
    await refused(
      world.edit(team, team.lecturer, RAW_TEST_DATA, (payload) =>
        withRow(payload, "log", "RUN-01", { ambient: 30 })
      )
    )
  ).toBeDefined()
})

it("counts a pick of a removed instrument as wrong, and holds the tests", async () => {
  const [log] = await database
    .select()
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, team.id),
        eq(toolRecords.toolId, INSTRUMENT_LOG)
      )
    )

  await database
    .update(toolRecords)
    .set({ payload: withoutRow(log!.payload, "instruments", "INS-03") })
    .where(eq(toolRecords.id, log!.id))

  expect((await checksNow())["CHK-03"]).toEqual([
    "4 of 5",
    "Not cleared: PRE-02.",
  ])

  const { screens } = await world.view(team, team.kwaku, "04F")

  expect(screens.find(({ toolId }) => toolId === PRE_TEST)!.wrong).toBe(1)
  // Each of its ten runs picks it.
  expect(screens.find(({ toolId }) => toolId === RAW_TEST_DATA)!.wrong).toBe(10)
})

it("is not complete without its photo", async () => {
  await world.tickAll(team, team.kwaku, "04F")
  expect((await world.view(team, team.kwaku, "04F")).isComplete).toBe(true)
  await edit(PRE_TEST, (payload) => ({ ...payload, rigPhoto: null }))

  const { isComplete, screens } = await world.view(team, team.kwaku, "04F")

  expect(isComplete).toBe(false)
  expect(screens.find(({ toolId }) => toolId === PRE_TEST)!.wrong).toBe(1)
})
