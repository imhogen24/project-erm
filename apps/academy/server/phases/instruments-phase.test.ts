import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { VARIABLES } from "@/lib/control-limits"
import { EQUIPMENT } from "@/lib/equipment"
import { tableOf } from "@/lib/gate"
import { CHANNELS, INSTRUMENTS, MACHINES, SHEETS } from "@/lib/instruments"
import {
  CONTROL_LIMITS,
  EQUIPMENT_SCHEDULE,
  INSTRUMENT_PID,
} from "@/lib/tool-id"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"
import { createLinkedWorld } from "@/server/linked/testing"
import { changeRoles } from "@/server/projects/change-people"
import { screenContent } from "@/server/pdf/screen-pdf"

import { readVersion } from "./read-version"
import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

// Each test takes a project through two approvals.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createLinkedWorld()

const { database, ctx } = world

const PHASE = "03E"

const writer = {
  name: "The leader",
  email: "leader@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

const filled = world.once(async () => {
  const made = await world.approvedLine()

  await fillScreens(
    database,
    {
      projectId: made.id,
      requestId: made.id,
      records: controlPhaseRecords(writer),
    },
    async () => made.kwaku
  )

  return made
})

let team: Team

beforeEach(async () => {
  team = await filled()
})

afterAll(async () => {
  await database.pool.end()
})

const page = () => world.view(team, team.kwaku, PHASE)

const shown = async (actor = team.kwaku, version?: string) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId: INSTRUMENT_PID, version },
  }))!

const problemOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)?.problem

const wrong = async () =>
  (await page()).screens.find(({ toolId }) => toolId === INSTRUMENT_PID)?.wrong

const edit = (
  change: (payload: JsonObject) => JsonObject,
  toolId: string = INSTRUMENT_PID
) =>
  world.edit(team, team.kwaku, toolId, (payload) =>
    change(
      Object.fromEntries(
        Object.entries(payload).filter(([key]) => key !== MACHINES)
      )
    )
  )

// Opens P4, changes its machines and has it approved again.
async function changeMachines(change: (payload: JsonObject) => JsonObject) {
  await world.reopenList(team)
  await world.edit(team, team.kwaku, EQUIPMENT_SCHEDULE, change)
  await world.submitList(team, world.minutes(3))
  await world.approveList(team, world.minutes(4))
}

const withoutMachine = (id: string) => (payload: JsonObject) => ({
  ...payload,
  [EQUIPMENT]: tableOf(payload, EQUIPMENT).filter((row) => row.id !== id),
})

async function handIn(minute: number) {
  await world.tickAll(team, team.kwaku, PHASE)
  await world.sign(team, team.kwaku, "PL", { workbook: PHASE })
  await world.sign(team, team.esi, "AN", { workbook: PHASE })
  await world.sign(team, team.esi, "CA", { workbook: PHASE })
  await world.submit(team, team.kwaku, world.minutes(minute), PHASE)
}

describe("the instruments of a phase", () => {
  it("pass every check with the complete answers, and bring two release rows", async () => {
    const view = await page()

    expect(await wrong()).toBe(0)
    expect(
      view.checks
        .filter(({ id }) => /^CHK-0[3-6]$/.test(id))
        .map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["CHK-03", "16 of 16, 8 of 8 variables measured", undefined],
      ["CHK-04", "2 sheets, 10 of 10 machines", undefined],
      ["CHK-05", "0 do not match", undefined],
      ["CHK-06", "16 active, 36 spare", undefined],
    ])
    expect(view.releases).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "REL-02",
          deliverable: "P5.2 ISA-5.1 Master Instrument Index & PLC I/O",
          owner: "CA",
        }),
        expect.objectContaining({
          id: "REL-03",
          deliverable: "Issued P&IDs",
          owner: "CA",
        }),
      ])
    )
  })

  it("save with an orphan, and are not handed in with it", async () => {
    await edit((payload) =>
      withCell(payload, INSTRUMENTS, 8, { tag: "TT-703" })
    )

    expect(await problemOf("CHK-05")).toBe(
      "On no P&ID: TT-703. On a P&ID, not in the index: TT-702."
    )
    expect(await wrong()).toBe(0)
    expect((await page()).isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, world.minutes(5), PHASE))
    ).toBe("This phase cannot be submitted yet.")
  })

  it("count wrong answers, and ask nothing of a type in no use", async () => {
    await edit((payload) =>
      withCell(payload, INSTRUMENTS, 7, { tag: "Probe", ipRating: "65" })
    )
    expect(await wrong()).toBe(2)

    await edit((payload) => {
      const right = withCell(payload, INSTRUMENTS, 7, {
        tag: "TT-701",
        ipRating: "IP65",
      })

      return {
        ...right,
        [INSTRUMENTS]: tableOf(right, INSTRUMENTS).filter(
          ({ tag }) => tag !== "VFD-401"
        ),
        [CHANNELS]: tableOf(right, CHANNELS).map((row) =>
          row.type === "AO"
            ? { type: "AO", description: row.description! }
            : row
        ),
      }
    })
    expect(await wrong()).toBe(0)
    expect(await problemOf("CHK-06")).toBeUndefined()
  })

  it("read the interlocks and variables of P5.1 as saved now", async () => {
    await edit(
      (payload) =>
        withCell(payload, "interlocks", 0, { condition: "LT-900 low" }),
      CONTROL_LIMITS
    )
    expect(await problemOf("CHK-05")).toBe(
      "Named, but not in the index: LT-900 (INT-01)."
    )
    expect((await shown()).around.records[CONTROL_LIMITS]).toBeDefined()

    await edit(
      (payload) => ({
        ...payload,
        [VARIABLES]: tableOf(payload, VARIABLES).filter(
          ({ id }) => id !== "CTL-06"
        ),
      }),
      CONTROL_LIMITS
    )
    // The pick stays, as a wrong answer.
    expect(tableOf((await shown()).worked, INSTRUMENTS)[8]!.measures).toBe(
      "CTL-06"
    )
    expect(await wrong()).toBe(1)
  })
})

describe("the limit Spare PLC channels", () => {
  it("is followed while the phase is open, and kept once approved", async () => {
    await world.setLimit(team, "spare_plc_channels", "100")
    expect(await problemOf("CHK-06")).toBe("Not enough channels: AI.")
    expect(tableOf((await shown()).worked, CHANNELS)[0]).toMatchObject({
      needed: "20",
      gate: "Add Spare",
    })
  })
})

describe("the machines of P4", () => {
  it("that are removed stay picked as wrong answers", async () => {
    await changeMachines(withoutMachine("EQ-04"))

    expect(await wrong()).toBe(1)
    expect(await problemOf("CHK-04")).toBe("Not complete: PID-02.")
  })

  it("change after an approval: the phase is marked, and version 1 keeps its own", async () => {
    await changeRoles({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, personId: team.esi, roles: ["AN", "CA"] },
    })
    await handIn(1)
    await world.approve(team, team.lecturer, {
      workbook: PHASE,
      now: world.minutes(1),
    })
    await changeMachines(withoutMachine("EQ-04"))
    await world.setLimit(team, "spare_plc_channels", "100")

    const view = await page()

    expect(view.marks.open).toMatchObject([
      {
        changes: [
          {
            field: EQUIPMENT,
            usedIn: expect.arrayContaining([INSTRUMENT_PID]),
          },
        ],
      },
    ])
    expect(view.checks.filter(({ problem }) => problem)).toEqual([])
    expect(view.checks.find(({ id }) => id === "CHK-04")?.found).toBe(
      "2 sheets, 10 of 10 machines"
    )

    // Opened for a change, it follows both, and version 1 still does not.
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      now: world.minutes(6),
      screens: [INSTRUMENT_PID],
    })
    await world.reopen(team, team.lecturer, world.minutes(7))

    expect(await problemOf("CHK-04")).toBe("Not complete: PID-02.")
    expect(await problemOf("CHK-06")).toBe("Not enough channels: AI.")

    const first = await readVersion({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: PHASE, version: "1" },
    })

    expect(first.checks.find(({ id }) => id === "CHK-04")).toMatchObject({
      found: "2 sheets, 10 of 10 machines",
    })

    const keptScreen = await shown(team.kwaku, "1")
    const keptMachines = tableOf(keptScreen.values, MACHINES).map(({ id }) => id)

    const reopenedMachines = tableOf((await shown()).values, MACHINES).map(
      ({ id }) => id
    )

    expect(keptMachines).toHaveLength(10)
    expect(keptMachines).toContain("EQ-04")
    expect(reopenedMachines).toHaveLength(9)
    expect(reopenedMachines).not.toContain("EQ-04")

    const kept = keptScreen.worked

    expect(kept.machinesOnNoSheet).toBe("None")
    expect(tableOf(kept, CHANNELS)[0]).toMatchObject({
      needed: "12",
      gate: "Pass",
    })
  })
})

describe("who may see and change the screen", () => {
  it("lets the supervisor only read it, and hides it from strangers", async () => {
    expect((await shown(team.lecturer)).recordId).toBeDefined()
    expect(
      await refused(
        world.edit(team, team.lecturer, INSTRUMENT_PID, (payload) =>
          withCell(payload, INSTRUMENTS, 0, { signal: "Theirs" })
        )
      )
    ).toBe("This person may not write P5.2 on this project")

    for (const stranger of [team.abena, team.ama]) {
      await expect(shown(stranger)).rejects.toMatchObject({ code: "NOT_FOUND" })
    }
  })

  it("prints the tables, the drawings and what does not match, and never the machines it holds", async () => {
    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await shown()).recordId! },
    })

    const text = JSON.stringify(content.sections)

    for (const words of [
      "Flash Dryer Hot Air Inlet Thermocouple",
      "Dewatering–Flash Drying",
      "16-Ch AI Module",
      "On a P&ID, not in the index",
      '"drawing"',
    ]) {
      expect(text).toContain(words)
    }

    expect(text).not.toContain("Machines of the line")
    expect(tableOf((await shown()).worked, SHEETS)).toHaveLength(2)
  })
})
