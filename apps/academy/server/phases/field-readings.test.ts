import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  DATA_REPORT,
  EVIDENCE_AND_PRIOR_ART,
  FIELD_LOG,
  INSTRUMENT_LOG,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { at, createFieldWorld } from "./testing-field"

// Each test starts from an approved phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 })

const world = createFieldWorld()

const { database, ctx, started, submitPhase, approvePhase } = world

let team: Team

const rowsOf = z.array(z.record(z.string(), z.json()))

const view = (actor = team.kwaku) => world.view(team, actor, "04B")

const wrongOn = async (toolId: string) =>
  (await view()).screens.find((screen) => screen.toolId === toolId)!.wrong

const checkOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: rowsOf
      .parse(payload[table])
      .map((row) => (row.id === id ? { ...row, ...cell } : row)),
  }))

async function shown(toolId: string, version?: string) {
  const screen = await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, version },
  })

  return screen!
}

async function messagesOn(toolId: string) {
  const { tool, values, around } = await shown(toolId)

  return typedProblems(toolId, values, tool, around).map(({ row, message }) => [
    row,
    message,
  ])
}

async function optionsOf(toolId: string, table: string, key: string) {
  const { tool } = await shown(toolId)
  const field = tool.fields.find((each) => each.key === table)

  const column =
    field?.type === "table"
      ? field.columns.find((each) => each.key === key)
      : undefined

  return column?.type === "select" ? column.options : []
}

async function parameter(id: string, version?: string) {
  const { worked } = await shown(DATA_REPORT, version)

  return rowsOf.parse(worked.parameters).find((row) => row.id === id)
}

const isRefused = async () => {
  await world.tickAll(team, team.kwaku, "04B")

  return (
    (await refused(world.submit(team, team.kwaku, at(5), "04B"))) ===
    "This phase cannot be submitted yet."
  )
}

beforeEach(async () => {
  team = await started()
})

afterAll(async () => {
  await database.pool.end()
})

describe("the readings and the screens they follow", () => {
  it("keep their instrument when it is renamed", async () => {
    await setCell(INSTRUMENT_LOG, "instruments", "INS-05", {
      name: "Pyranometer SP-110",
    })

    expect(await optionsOf(FIELD_LOG, "readings", "instrument")).toContain(
      "INS-05: Pyranometer SP-110"
    )
    expect(await wrongOn(FIELD_LOG)).toBe(0)
  })

  it("are refused once their instrument expired, which stops the submission", async () => {
    await setCell(INSTRUMENT_LOG, "instruments", "INS-03", { interval: 60 })

    const says = "The calibration of INS-03 ran out on 30 Nov 2026."

    expect(await messagesOn(FIELD_LOG)).toEqual([
      [5, says],
      [6, says],
    ])
    expect(await wrongOn(FIELD_LOG)).toBe(2)
    expect(await checkOf("CHK-04")).toMatchObject({
      found: "6 verified, 0 flags open, 0 estimates",
      problem: "Calibration did not hold: MEA-06, MEA-07.",
    })
    expect((await shown(FIELD_LOG)).worked).toMatchObject({
      verifiedReadings: "6",
    })
    expect(await isRefused()).toBe(true)
  })

  it("stay with a removed instrument as a wrong answer", async () => {
    await world.edit(team, team.kwaku, INSTRUMENT_LOG, (payload) => ({
      ...payload,
      instruments: rowsOf
        .parse(payload.instruments)
        .filter(({ id }) => id !== "INS-04"),
    }))

    expect(await messagesOn(FIELD_LOG)).toEqual([
      [7, "INS-04 is not one of the options"],
    ])
    expect((await checkOf("CHK-04")).problem).toBe("Not complete yet: MEA-08.")
  })

  it("ask how a flag was settled, on the phase page too", async () => {
    await setCell(FIELD_LOG, "readings", "MEA-02", {
      status: "Flagged — Outlier",
    })

    expect(await wrongOn(FIELD_LOG)).toBe(1)
    expect((await checkOf("CHK-04")).problem).toBe("Flags to settle: MEA-02.")

    await setCell(FIELD_LOG, "readings", "MEA-02", {
      settled: "Lamp left on beside the sensor.",
    })

    expect(await wrongOn(FIELD_LOG)).toBe(0)
    expect((await checkOf("CHK-04")).problem).toBeUndefined()
  })

  it("offer P2.5 only those that are Measured — Pass, and leave a pick that is not as a wrong answer", async () => {
    await setCell(FIELD_LOG, "readings", "MEA-02", { status: "Estimate Only" })

    const offered = await optionsOf(DATA_REPORT, "parameters", "readings")

    expect(offered).toHaveLength(7)
    expect(offered[0]).toBe("MEA-01: Peak Solar Irradiance (Noon Clear)")
    expect(await messagesOn(DATA_REPORT)).toEqual([
      [0, "MEA-02 is not one of the options"],
    ])
    expect(await parameter("DAT-01")).toMatchObject({
      samples: "1",
      mean: "845",
      gate: "-",
    })
    expect((await checkOf("CHK-05")).problem).toBe(
      "Only 4 of 5 parameters are complete."
    )
    expect(await wrongOn(DATA_REPORT)).toBe(1)
  })

  it("follow the limit", async () => {
    await world.setLimit(team, "min_field_readings", "9")

    expect((await checkOf("CHK-04")).problem).toBe(
      "Only 8 of 9 readings are verified."
    )
    expect(await wrongOn(FIELD_LOG)).toBe(1)
    expect(await messagesOn(FIELD_LOG)).toEqual([
      [undefined, "Add at least 9 rows."],
    ])
  })
})

describe("the end of the phase", () => {
  it("cannot be submitted while a source is open", async () => {
    await setCell(SOURCE_LOG, "limitations", "LIM-01", { status: "Open" })

    expect(await isRefused()).toBe(true)
  })

  it("opens the literature phase once it is signed and approved", async () => {
    await submitPhase(team, "04B", 5)
    expect((await view()).state).toBe("in_review")
    await world.approve(team, team.lecturer, { workbook: "04B", now: at(6) })

    expect((await view()).state).toBe("approved")
    expect(await world.view(team, team.kwaku, "04C")).toMatchObject({
      state: "open",
      screens: [
        { toolId: SEARCH_STRATEGY },
        { toolId: SOURCE_SCREENING },
        { toolId: EVIDENCE_AND_PRIOR_ART },
        { toolId: SYNTHESIS_AND_GAPS },
      ],
    })
  })

  it("keeps the numbers of version 1 after a reading and a calibration changed", async () => {
    await approvePhase(team, "04B", 10)
    await world.ask(team, team.kwaku, {
      workbook: "04B",
      screens: [FIELD_LOG, INSTRUMENT_LOG],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))
    await setCell(FIELD_LOG, "readings", "MEA-01", { value: 700 })
    await setCell(INSTRUMENT_LOG, "instruments", "INS-03", { interval: 60 })

    expect(await parameter("DAT-01")).toMatchObject({ mean: "605" })
    expect(await parameter("DAT-04")).toMatchObject({ mean: "-", gate: "-" })

    expect(await parameter("DAT-01", "1")).toMatchObject({
      samples: "2",
      mean: "677.5",
      spread: "236.88",
      gate: "Verified",
    })
    expect(await parameter("DAT-04", "1")).toMatchObject({
      mean: "27.8",
      gate: "Verified",
    })
    expect((await shown(FIELD_LOG, "1")).worked).toMatchObject({
      verifiedReadings: "8",
    })

    const statuses = async (version?: string) =>
      rowsOf
        .parse((await shown(DATA_REPORT, version)).worked.summary)
        .map(({ status }) => status)

    expect(await statuses("1")).toEqual(Array(4).fill("Passed"))
    expect(await statuses()).toEqual(["Passed", "Passed", "Failed", "Failed"])
  })
})
