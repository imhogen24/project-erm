import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  MASS_BALANCE,
} from "@/lib/tool-id"
import { createLinkedWorld, CUSTOM } from "@/server/linked/testing"

import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

// Each test takes a project through several approvals.
vi.setConfig({ testTimeout: 60_000 })

const world = createLinkedWorld()

const { database, ctx } = world

const PHASE = "03D"

const filled = world.once(async () => {
  const made = await world.openLine()

  await world.fillList(made)
  await world.tickAll(made, made.kwaku, PHASE)

  return made
})

let team: Team

beforeEach(async () => {
  team = await filled()
})

afterAll(async () => {
  await database.pool.end()
})

const PEAK =
  "1,150 kg/hr raw feed, 244.732 kg/hr of water to evaporate, 185.44 kW heat, 41.975 kW electricity"

const shown = async (toolId: string, version?: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const page = () => world.view(team, team.kwaku, PHASE)

const problems = async () => (await page()).checks.map(({ problem }) => problem)

const unitsOffered = async (version?: string) =>
  (await shown(EQUIPMENT_SCHEDULE, version)).tool.fields.flatMap((field) =>
    field.type === "table"
      ? field.columns.flatMap((column) =>
          column.type === "select" && column.multiple ? column.options : []
        )
      : []
  )

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

// Opens P3 for a change.
async function reopenFlow() {
  await world.ask(team, team.kwaku, {
    workbook: "03C",
    screens: [DESIGN_BASIS],
    now: world.minutes(10),
  })
  await world.reopen(team, team.lecturer, world.minutes(11))
}

async function approveFlow() {
  await world.tickAll(team, team.kwaku, "03C")
  await world.signFor(team, "03C")
  await world.submit(team, team.kwaku, world.minutes(12), "03C")
  await world.approve(team, team.lecturer, {
    workbook: "03C",
    now: world.minutes(13),
  })
}

// An answer that names UOP-06 where it named UOP-05.
const renamed = z
  .record(z.string(), z.json())
  .transform((payload) =>
    z
      .record(z.string(), z.json())
      .parse(JSON.parse(JSON.stringify(payload).replaceAll("UOP-05", "UOP-06")))
  )

const renameDryer = () =>
  edit(DESIGN_BASIS, (payload) =>
    withCell(payload, "unitOperations", 4, { name: "Belt Dryer" })
  )

describe("the phase with the sample", () => {
  it("is complete, with the units of P3 in its checks though nobody typed them", async () => {
    const { screens, checks, isComplete } = await page()

    expect(screens).toMatchObject([
      { toolId: EQUIPMENT_SCHEDULE, wrong: 0 },
      { toolId: EQUIPMENT_DATASHEETS, wrong: 0 },
      { toolId: "03D-P4.3", wrong: 0 },
      { toolId: "03D-P4.4", wrong: 0 },
    ])
    expect(
      checks.slice(0, 3).map(({ found, problem }) => [found, problem])
    ).toEqual([
      ["10 machines, 7 bought, 3 custom, 60.2 kW installed", undefined],
      ["5 of 5", undefined],
      ["6 of 6 complete, 3 of 3 custom machines", undefined],
    ])
    expect(checks.every(({ problem }) => problem === undefined)).toBe(true)
    expect(isComplete).toBe(true)
  })

  it("shows what it works out, and never the units it holds", async () => {
    const schedule = await shown(EQUIPMENT_SCHEDULE)

    expect(schedule.worked).toMatchObject({
      peakCase: PEAK,
      machineCount: "10",
      installedPower: "60.2 kW",
      unitsCovered: "5 of 5",
    })
    expect(schedule.tool.fields.map(({ key }) => key)).not.toContain("units")
    expect((await shown(EQUIPMENT_DATASHEETS)).worked).toMatchObject({
      customWithout: "None",
      completeCount: "6 of 6",
      customCovered: "3 of 3",
    })
  })

  it("counts each wrong answer, and still saves the draft", async () => {
    await world.editMachine(team, 3, { quantity: 1.5, unitPower: -1 })
    await world.editDatasheet(team, "EQ-02", {
      length: 0,
      operatingMass: 300,
      supply: "400V",
    })

    const { screens, isComplete } = await page()

    expect(screens).toMatchObject([
      { wrong: 2 },
      { wrong: 3 },
      { wrong: 0 },
      { wrong: 0 },
    ])
    expect(isComplete).toBe(false)
  })

  it("keeps a pick of a machine that is renamed or moved, and refuses one that is gone", async () => {
    await edit(EQUIPMENT_SCHEDULE, (payload) => ({
      ...payload,
      equipment: tableOf(payload, "equipment")
        .map((row) =>
          row.id === "EQ-02" ? { ...row, name: "Drum Peeler" } : row
        )
        .toReversed(),
    }))

    const peeler = async () =>
      tableOf((await shown(EQUIPMENT_DATASHEETS)).worked, "datasheets").find(
        ({ id }) => id === "DSH-02"
      )

    expect(await peeler()).toMatchObject({
      machine: "EQ-02",
      name: "Drum Peeler",
      complete: "Yes",
    })

    await edit(EQUIPMENT_SCHEDULE, (payload) => ({
      ...payload,
      equipment: tableOf(payload, "equipment").filter(
        ({ id }) => id !== "EQ-02"
      ),
    }))
    expect(await peeler()).toMatchObject({
      machine: "EQ-02",
      name: "-",
      complete: "No",
    })
    expect((await page()).screens).toMatchObject([
      { wrong: 0 },
      { wrong: 1 },
      { wrong: 0 },
      { wrong: 1 },
    ])
    expect((await problems()).slice(0, 3)).toEqual([
      undefined,
      "No machine for: UOP-02.",
      "Not complete: DSH-02. No datasheet for any machine of: UOP-02.",
    ])
  })

  it("lists a machine that becomes custom under the datasheets", async () => {
    await world.editMachine(team, 3, { route: CUSTOM })

    expect((await shown(EQUIPMENT_DATASHEETS)).worked.customWithout).toBe(
      "EQ-04: Progressive Cavity Mash Pump"
    )
    expect((await problems())[2]).toBe(
      "Custom machine without a datasheet: EQ-04."
    )
  })
})

describe("who may do what", () => {
  it("nobody types what the app fills in, the supervisor types nothing, and a stranger finds nothing", async () => {
    const typed: JsonObject[] = [{ peakCase: "2,000 kg/hr" }, { units: [] }]

    for (const cells of typed) {
      expect(
        await refused(
          edit(EQUIPMENT_SCHEDULE, (payload) => ({ ...payload, ...cells }))
        )
      ).not.toBe("it was not refused")
    }

    for (const toolId of [EQUIPMENT_SCHEDULE, EQUIPMENT_DATASHEETS]) {
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => payload)
        )
      ).not.toBe("it was not refused")
      expect(
        (await shown(toolId, undefined, team.lecturer)).recordId
      ).toBeDefined()

      for (const stranger of [team.abena, team.ama]) {
        await expect(shown(toolId, undefined, stranger)).rejects.toMatchObject({
          code: "NOT_FOUND",
        })
      }
    }
  })
})

describe("a change of P3", () => {
  it("shows no peak case while it is open, and the new one once it is approved", async () => {
    await reopenFlow()
    expect((await shown(EQUIPMENT_SCHEDULE)).worked.peakCase).toBe("-")

    await edit(ENERGY_BALANCE, (payload) =>
      withCell(payload, "seasonalFactors", 0, { electricalFactor: 1.2 })
    )
    await approveFlow()

    expect((await shown(EQUIPMENT_SCHEDULE)).worked.peakCase).toBe(
      PEAK.replace("41.975", "43.8")
    )
    // The peak case is worked out from it (`uses` in the gate).
    expect((await page()).marks.open).toMatchObject([
      {
        changes: [
          {
            field: "seasonalFactors",
            usedIn: [EQUIPMENT_SCHEDULE],
          },
        ],
      },
    ])
  })

  it("of its units marks an approved P4, which keeps the units it was judged by", async () => {
    await world.submitList(team, world.minutes(3))
    await world.approveList(team, world.minutes(4))

    await reopenFlow()
    await renameDryer()
    await approveFlow()

    const { marks, checks } = await page()

    expect(marks.open).toMatchObject([
      {
        changes: [
          {
            field: "unitOperations",
            usedIn: [EQUIPMENT_SCHEDULE],
          },
        ],
      },
    ])
    expect(checks.every(({ problem }) => problem === undefined)).toBe(true)
    expect((await unitsOffered())[4]).toBe(
      "UOP-05: 500-DRY: Pneumatic Flash Dryer"
    )

    // Open again, it follows P3 of today, and its first version does not.
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      screens: [EQUIPMENT_SCHEDULE],
      now: world.minutes(14),
    })
    await world.reopen(team, team.lecturer, world.minutes(15))

    expect((await unitsOffered())[4]).toBe("UOP-05: Belt Dryer")
    expect((await unitsOffered("1"))[4]).toBe(
      "UOP-05: 500-DRY: Pneumatic Flash Dryer"
    )

    const first = await shown(EQUIPMENT_SCHEDULE, "1")

    expect(first.worked).toMatchObject({ unitsCovered: "5 of 5" })
    expect(first.worked).not.toHaveProperty("peakCase")
    expect(first.tool.fields.map(({ key }) => key)).not.toContain("peakCase")
    expect((await shown(EQUIPMENT_DATASHEETS, "1")).worked).toMatchObject({
      completeCount: "6 of 6",
    })
  })

  it("that removes a unit makes no answer of an approved P4 wrong", async () => {
    await world.submitList(team, world.minutes(3))
    await world.approveList(team, world.minutes(4))

    const wrong = async () => (await page()).screens.map((each) => each.wrong)

    expect(await wrong()).toEqual([0, 0, 0, 0])

    await reopenFlow()
    await edit(DESIGN_BASIS, (payload) => ({
      ...payload,
      unitOperations: [
        ...tableOf(payload, "unitOperations").filter(
          ({ id }) => id !== "UOP-05"
        ),
        {
          name: "Packing",
          function: "Bag the flour",
          temperature: 30,
          pressure: 1,
          buffer: "None",
          sourcing: "OEM / COTS",
          tagged: "Yes",
        },
      ],
    }))

    expect(await wrong()).toEqual([0, 0, 0, 0])

    // The other screens of P3 name the new unit in place of the removed one.
    for (const toolId of [MASS_BALANCE, ENERGY_BALANCE]) {
      await edit(toolId, (payload) => renamed.parse(payload))
    }

    await approveFlow()
    expect(await wrong()).toEqual([0, 0, 0, 0])

    // Open again, it is judged by the units of today, and UOP-05 is gone.
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      screens: [EQUIPMENT_SCHEDULE],
      now: world.minutes(14),
    })
    await world.reopen(team, team.lecturer, world.minutes(15))
    expect((await wrong())[0]).toBeGreaterThan(0)
  })

  it("that adds a unit fails CHK-02 of a P4 that is open", async () => {
    await reopenFlow()
    await edit(DESIGN_BASIS, (payload) => ({
      ...payload,
      unitOperations: [
        ...tableOf(payload, "unitOperations"),
        { name: "Packing" },
      ],
    }))

    expect((await problems())[1]).toBe("No machine for: UOP-06.")
  })
})

describe("before anything is saved", () => {
  it("P4.1 already has the units and the peak case", async () => {
    team = await world.openLine()

    expect((await shown(EQUIPMENT_SCHEDULE)).worked).toMatchObject({
      peakCase: PEAK,
      machineCount: "0",
      unitsCovered: "0 of 5",
    })
  })
})
