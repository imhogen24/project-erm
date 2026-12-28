import { itemGridWorkedOf } from "@imhogen/engine/fields/item-grid"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { projectPhases } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  DOE_PLAN,
  INSTRUMENT_LOG,
  PRE_TEST,
  RAW_TEST_DATA,
} from "@/lib/tool-id"
import { fillExperiments } from "@/scripts/db/seed-experiments"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { withRow } from "@/samples/test-data"

import { usesOf } from "./phase-uses"
import { readShownScreen } from "./shown-screen"
import type { Team } from "./testing"
import { at, createFieldWorld } from "./testing-field"

// The instruments really go through the app here, so a change of them is marked.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createFieldWorld()

const { database, ctx } = world

// The second phase approved, and the sixth filled in and approved. Those between them
// are stood in for.
const approved = world.once(async () => {
  const made = await world.started()

  await world.approvePhase(made, "04B", 5)
  await database
    .insert(projectPhases)
    .values([
      ...(["04C", "04D", "04E"] as const).map((workbook) => ({
        projectId: made.id,
        workbook,
        state: "approved" as const,
        openedAt: at(7),
        approvedAt: at(7),
      })),
      { projectId: made.id, workbook: "04F" as const, openedAt: at(8) },
    ])
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state: "approved", openedAt: at(7), approvedAt: at(7) },
    })
  await fillExperiments({
    projectId: made.id,
    outcome: "Supported",
    save: (toolId, values) => world.save(made, made.kwaku, toolId, values),
    team: ctx(made.kwaku),
    lecturer: ctx(made.lecturer),
    now: at(9),
  })
  await world.tickAll(made, made.kwaku, "04F")

  for (const [role, person] of [
    ["DE", made.esi],
    ["AN", made.abena],
    ["TE", made.kwaku],
  ] as const) {
    await world.sign(made, person, role, { workbook: "04F" })
  }

  await world.submit(made, made.kwaku, at(10), "04F")
  await world.approve(made, made.lecturer, { workbook: "04F", now: at(11) })

  return made
})

let team: Team

beforeEach(async () => {
  team = await approved()
})

afterAll(async () => {
  await database.pool.end()
})

const view = () => world.view(team, team.kwaku, "04F")

const shown = async (toolId: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId },
  }))!.worked

it("names the register of instruments and the plan as what both screens use", () => {
  const uses = usesOf("04F").map(({ screen, tool, field }) => [
    screen,
    tool,
    field,
  ])

  expect(uses).toEqual(
    expect.arrayContaining([
      [PRE_TEST, INSTRUMENT_LOG, "instruments"],
      [RAW_TEST_DATA, INSTRUMENT_LOG, "instruments"],
    ])
  )
})

it("keeps the numbers of an approved phase when the limit and an instrument change, and marks it", async () => {
  const before = {
    pre: await shown(PRE_TEST),
    data: await shown(RAW_TEST_DATA),
    checks: (await view()).checks,
  }

  expect(before.checks.every(({ problem }) => !problem)).toBe(true)

  await world.setLimit(team, "max_relative_uncertainty", "3")
  await world.setLimit(team, "min_replicates", "5")

  await world.ask(team, team.kwaku, {
    workbook: "04B",
    screens: [INSTRUMENT_LOG],
    now: at(20),
  })
  await world.reopen(team, team.lecturer, at(21))
  // The pyranometer now ran out the day before the tests.
  await world.edit(team, team.kwaku, INSTRUMENT_LOG, (payload) => ({
    ...withRow(payload, "instruments", "INS-05", { interval: 44 }),
    reportDate: "2026-12-15",
  }))
  await world.approvePhase(team, "04B", 22)

  expect(await shown(PRE_TEST)).toEqual(before.pre)
  expect(await shown(RAW_TEST_DATA)).toEqual(before.data)
  expect((await view()).checks).toEqual(before.checks)
  expect(before.pre).toMatchObject({
    highestUncertainty: "3.24%",
    uncertaintyLimit: "3.5%",
    testing: "Cleared for testing",
  })

  const [mark] = (await view()).marks.open

  expect(mark!.changes).toEqual([
    expect.objectContaining({
      field: "instruments",
      screen: expect.objectContaining({ toolId: INSTRUMENT_LOG }),
      usedIn: expect.arrayContaining([PRE_TEST, RAW_TEST_DATA]),
    }),
  ])
})

it("has the worked-out values in the PDF and in Export data", async () => {
  const recordOf = async (toolId: string) =>
    (await currentRecordId(database, team.id, toolId))!

  const printed = async (toolId: string) => {
    const content = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: await recordOf(toolId) },
    })

    return JSON.stringify(content)
  }

  const pre = await printed(PRE_TEST)

  for (const text of ["0.144222", "3.24%", "3.5%", "Cleared for testing"]) {
    expect(pre).toContain(text)
  }

  const data = await printed(RAW_TEST_DATA)

  for (const text of ["367.845", "4.336", "330.33", "140.12", "10 of 10"]) {
    expect(data).toContain(text)
  }

  const exported = async (toolId: string) =>
    (
      await screenDataOf({
        ctx: ctx(team.kwaku),
        input: { recordId: await recordOf(toolId) },
      })
    ).data

  expect(JSON.stringify(await exported(PRE_TEST))).toContain("0.144222")
  expect(JSON.stringify(await exported(RAW_TEST_DATA))).toContain("367.845")
  // The plan it follows is still the one that was approved.
  expect(
    itemGridWorkedOf((await shown(RAW_TEST_DATA)).derivedWorked).foot.average!
      .items["CAL-02"]
  ).toEqual({ value: "4.117" })
  expect(tableOf(await shown(RAW_TEST_DATA), "log")).toHaveLength(10)
  expect((await shown(DOE_PLAN)).plannedRuns).toBe("10")
})
