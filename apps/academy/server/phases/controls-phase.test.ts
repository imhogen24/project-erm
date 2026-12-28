import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { toolRecords } from "@/db/schema"
import { VARIABLES } from "@/lib/control-limits"
import { EQUIPMENT } from "@/lib/equipment"
import { tableOf } from "@/lib/gate"
import { CONTROL_LIMITS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { fillScreens } from "@/scripts/db/seed-screens"
import { createLinkedWorld } from "@/server/linked/testing"
import { screenContent } from "@/server/pdf/screen-pdf"

import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

// Each test takes a project through two approvals.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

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

const shown = async (actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId: CONTROL_LIMITS },
  }))!

const page = () => world.view(team, team.kwaku, PHASE)

const problemOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)?.problem

// Of P5.1. The other screens of the phase have tests of their own.
const wrong = async () =>
  (await page()).screens
    .filter(({ toolId }) => toolId === CONTROL_LIMITS)
    .map((screen) => screen.wrong)

const edit = (change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, CONTROL_LIMITS, change)

const machinesOffered = async () =>
  (await shown()).tool.fields.flatMap((field) =>
    field.type === "table" && field.key === VARIABLES
      ? field.columns.flatMap((column) =>
          column.type === "select" && column.key === "machines"
            ? column.options
            : []
        )
      : []
  )

// Opens P4, changes its machines and has it approved again.
async function changeMachines(change: (payload: JsonObject) => JsonObject) {
  await world.reopenList(team)
  await world.edit(team, team.kwaku, EQUIPMENT_SCHEDULE, change)
  await world.submitList(team, world.minutes(3))
  await world.approveList(team, world.minutes(4))
}

describe("the phase Controls and hazards", () => {
  it("is complete with the sheet's answers, and one release row", async () => {
    const view = await page()

    expect(await wrong()).toEqual([0])
    expect(
      view.checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual(
      expect.arrayContaining([
        ["CHK-01", "8 of 8", undefined],
        ["CHK-02", "5 of 5", undefined],
      ])
    )
    expect(view.releases).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "REL-01",
          deliverable: "P5.1 Control Philosophy & SIS Interlock Matrix",
          owner: "CA",
        }),
      ])
    )
  })

  it("saves a draft with wrong limits, and is not handed in with it", async () => {
    await world.tickAll(team, team.kwaku, PHASE)
    await edit((payload) => withCell(payload, VARIABLES, 4, { highAlarm: 170 }))

    expect(await problemOf("CHK-01")).toBe("Limits not complete: CTL-05.")
    expect(await wrong()).toEqual([1])

    const view = await page()

    expect(view.isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, world.minutes(5), PHASE))
    ).toBe("This phase cannot be submitted yet.")
    expect((await page()).state).toBe("open")
  })

  it("gives a new row the next ID, never one of a removed row", async () => {
    await edit((payload) => ({
      ...payload,
      [VARIABLES]: tableOf(payload, VARIABLES).slice(0, 7),
    }))
    await edit((payload) => ({
      ...payload,
      [VARIABLES]: [...tableOf(payload, VARIABLES), { variable: "Level" }],
    }))

    expect(
      tableOf((await shown()).worked, VARIABLES).map(({ id }) => id)
    ).toEqual([
      "CTL-01",
      "CTL-02",
      "CTL-03",
      "CTL-04",
      "CTL-05",
      "CTL-06",
      "CTL-07",
      "CTL-09",
    ])
  })
})

describe("the machines of P4", () => {
  it("are offered as ID and name", async () => {
    const offered = await machinesOffered()

    expect(offered).toHaveLength(10)
    expect(offered[6]).toMatch(/^EQ-07: ./)
  })

  it("may be renamed, which breaks no pick and marks the phase", async () => {
    await changeMachines((payload) =>
      withCell(payload, EQUIPMENT, 6, { name: "Ring Dryer" })
    )

    expect((await machinesOffered())[6]).toBe("EQ-07: Ring Dryer")
    expect(await wrong()).toEqual([0])
    expect((await page()).marks.open).toMatchObject([
      {
        changes: [
          {
            field: EQUIPMENT,
            usedIn: expect.arrayContaining([CONTROL_LIMITS]),
          },
        ],
      },
    ])
  })

  it("may be removed, and a pick of one stays as a wrong answer until another is picked", async () => {
    await edit((payload) =>
      withCell(payload, VARIABLES, 0, { machines: "EQ-04" })
    )
    expect(await wrong()).toEqual([0])

    await changeMachines((payload) => ({
      ...payload,
      [EQUIPMENT]: tableOf(payload, EQUIPMENT).filter(
        ({ id }) => id !== "EQ-04"
      ),
    }))

    expect(tableOf((await shown()).worked, VARIABLES)[0]!.machines).toBe(
      "EQ-04"
    )
    expect(await wrong()).toEqual([1])

    await edit((payload) =>
      withCell(payload, VARIABLES, 0, { machines: "EQ-01" })
    )
    expect(await wrong()).toEqual([0])
  })
})

describe("who may see and change the screen", () => {
  it("lets the supervisor only read it, and hides it from strangers", async () => {
    const { recordId } = await shown(team.lecturer)

    const saved = () =>
      database.select().from(toolRecords).where(eq(toolRecords.id, recordId!))

    const before = await saved()

    expect(before).toHaveLength(1)
    expect(
      await refused(
        world.edit(team, team.lecturer, CONTROL_LIMITS, (payload) =>
          withCell(payload, VARIABLES, 0, { variable: "Theirs" })
        )
      )
    ).toBe("This person may not write P5.1 on this project")
    expect(await saved()).toEqual(before)

    for (const stranger of [team.abena, team.ama]) {
      await expect(shown(stranger)).rejects.toMatchObject({ code: "NOT_FOUND" })
    }
  })

  it("prints both tables with what the app works out", async () => {
    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await shown()).recordId! },
    })

    const text = JSON.stringify(content.sections)

    for (const words of [
      "CTL-08",
      "Hot Air Inlet Temperature",
      "Limit Defined?",
      "8 of 8",
      "INT-05",
      "Zero-Energy Safe Stop",
      "5 of 5",
    ]) {
      expect(text).toContain(words)
    }
  })
})
