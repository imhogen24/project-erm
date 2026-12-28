import type { JsonObject } from "@imhogen/engine/db/schema"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import { FINISHED_MACHINES } from "@/lib/placed-machines"
import { SPACE_SLP } from "@/lib/tool-id"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { readShownScreen } from "@/server/phases/shown-screen"
import type { Team } from "@/server/phases/testing"

import { readOrigin } from "./read-origin"
import { PEELER } from "./testing"
import { createFinishedWorld, KEPT_PLAN, PLACED } from "./testing-finished"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const world = createFinishedWorld()

const { database, ctx, minutes } = world

const LAYOUT = "03F"

const LABEL = "Finished custom machines"

const WHY =
  "P6 ended with a thesis-only pass, so this project cannot feed a linked project."

afterAll(async () => {
  await database.pool.end()
})

const statusRow = async (team: Team) =>
  (await world.listOf(team)).rows.find(({ result }) => result.id === "EQ-02")!

const originOf = (projectId: string, actor: string) =>
  readOrigin({ ctx: ctx(actor), input: { projectId } })

const asked = async (team: Team) => ({
  ctx: ctx(team.kwaku),
  input: {
    recordId: (await currentRecordId(database, team.id, SPACE_SLP))!,
  },
})

// What P6.1 says of the machines, in its PDF and its export.
async function inFiles(team: Team) {
  const { data } = await screenDataOf(await asked(team))

  return {
    pdf: JSON.stringify(await screenContent(await asked(team))),
    data: JSON.stringify(data),
  }
}

const checkOf = async (team: Team) =>
  (await world.view(team, team.kwaku, LAYOUT)).checks.find(
    ({ id }) => id === "CHK-07"
  )

const missingOf = async (team: Team) =>
  (await world.view(team, team.kwaku, LAYOUT)).screens.find(
    ({ toolId }) => toolId === SPACE_SLP
  )!.wrong

describe("a finished machine", () => {
  it("gives its real size, its mass, its parts and what was planned", async () => {
    const team = await world.openLayout()
    const machine = await world.finishedMachine(team)
    const { requestId: code } = await world.projectOf(machine)
    const page = await world.finishedPage(team)

    expect(page).toMatchObject({
      id: "EQ-02",
      name: PEELER,
      finishedAt: minutes(20),
      takenFrom: ["P3, Version 1", "P5, Version 1"],
      size: { length: 820, width: 660, height: 910, dryMass: 57.6 },
      planned: { length: 1800, width: 1000, height: 1350, dryMass: 380 },
      project: { title: PEELER, code, path: `/projects/${machine}` },
      cost: 4125,
      layoutState: "Not placed yet",
    })
    expect(page.parts).toHaveLength(18)
    expect(page.parts[0]).toMatchObject({
      id: "BOM-01",
      partNumber: "IGA-CP-FRM-001",
      name: "Base Frame Weldment (40x40x3 SHS)",
      totalMass: 13.8,
      totalCost: 390,
    })
    expect(page.parts.map(({ id }) => id)).toEqual(
      page.parts.map(({ id }) => id).toSorted()
    )
    expect((await statusRow(team)).sentBack).toEqual({ refused: undefined })
    expect((await originOf(machine, team.kwaku))?.sentBack).toEqual({
      at: minutes(20),
    })
  })

  it("says nothing before its final approval, or once it was closed early", async () => {
    const team = await world.openLayout()
    const machine = await world.waitingMachine(team)

    expect((await statusRow(team)).sentBack).toBeUndefined()
    expect((await originOf(machine, team.kwaku))?.sentBack).toBeUndefined()
    await expect(world.finishedPage(team)).rejects.toThrow("Page not found")

    await world.closeEarly(machine, team.kwaku)

    await expect(world.finishedPage(team)).rejects.toThrow("Page not found")
    expect(await world.rowsOf(team)).toEqual([])
  })

  it("says why not after a thesis-only pass", async () => {
    const team = await world.openLayout()

    const machine = await world.waitingMachine(team, "EQ-02", {
      isThesisOnly: true,
    })

    await world.finalApproval(team, machine)

    expect((await statusRow(team)).sentBack).toEqual({ refused: WHY })
    expect((await originOf(machine, team.kwaku))?.sentBack).toEqual({
      refused: WHY,
    })
    await expect(world.finishedPage(team)).rejects.toThrow("Page not found")
    expect(await world.rowsOf(team)).toEqual([])
    expect(await missingOf(team)).toBe(0)
  })
})

describe("who reads the details", () => {
  it("is everyone on the process project, with a link only for who is on the machine's", async () => {
    const team = await world.openLayout()
    const machine = await world.finishedMachine(team)
    const observer = await world.addAs(team.id, "Observer")
    const mentor = await world.addAs(team.id, "Mentor")
    const onlyThere = await world.addAs(machine, "DE")

    for (const actor of [team.kwaku, team.esi, team.lecturer]) {
      expect((await world.finishedPage(team, { actor })).project.path).toBe(
        `/projects/${machine}`
      )
    }

    for (const actor of [observer, mentor]) {
      const page = await world.finishedPage(team, { actor })

      expect(page.parts).toHaveLength(18)
      expect(page.project.path).toBeUndefined()
      // Not even its ID reaches them.
      expect(JSON.stringify(page)).not.toContain(machine)
    }

    for (const actor of [onlyThere, team.ama, team.yaw]) {
      await expect(world.finishedPage(team, { actor })).rejects.toThrow(
        "Page not found"
      )
    }

    await expect(
      world.finishedPage(team, { resultId: "EQ-05" })
    ).rejects.toThrow("Page not found")
  })
})

describe("the table on P6.1", () => {
  it("asks for its row in an open phase, and works it out", async () => {
    const team = await world.openLayout()

    expect(await missingOf(team)).toBe(0)
    await world.finishedMachine(team)
    expect(await missingOf(team)).toBeGreaterThan(0)
    await expect(world.submitLayout(team)).rejects.toThrow()

    const { tool, worked } = await world.slp(team)

    expect(tool.fields.at(-1)).toMatchObject({ label: LABEL })
    expect(worked[FINISHED_MACHINES]).toMatchObject([
      {
        machine: "EQ-02",
        name: PEELER,
        size: "820 x 660 x 910",
        dryMass: "57.6",
        floorArea: "-",
      },
    ])

    await world.place(team, { "EQ-02": PLACED })
    expect(await missingOf(team)).toBe(0)
    expect(await checkOf(team)).toMatchObject({ found: "1 of 1" })
    expect(await world.stateIn(team)).toBe("In the open layout")

    for (const text of Object.values(await inFiles(team))) {
      expect(text).toContain(LABEL)
      expect(text).toContain("820 x 660 x 910")
      expect(text).toContain("0.54")
    }
  })

  it.each<[string, JsonObject, boolean]>([
    ["Planned size alone", KEPT_PLAN, true],
    [
      "Finished machine without a zone",
      { sizeUsed: "Finished machine", count: 1 },
      false,
    ],
    [
      "Finished machine without a number",
      { sizeUsed: "Finished machine", zone: "ZN-02" },
      false,
    ],
    ["0 machines", { ...PLACED, count: 0 }, false],
    ["half a machine", { ...PLACED, count: 0.5 }, false],
    ["a zone that is not there", { ...PLACED, zone: "ZN-99" }, false],
  ])("with %s is complete: %s", async (_, row, isComplete) => {
    const team = await world.openLayout()

    await world.finishedMachine(team)
    await world.place(team, { "EQ-02": row })
    expect((await missingOf(team)) === 0).toBe(isComplete)
  })

  it("fails its check, and no save, in a zone that is too small", async () => {
    const team = await world.openLayout()

    await world.finishedMachine(team)
    await world.place(team, { "EQ-02": PLACED })
    await world.edit(team, team.kwaku, SPACE_SLP, (payload) => ({
      ...payload,
      zones: tableOf(payload, "zones").map((zone) =>
        zone.id === "ZN-02" ? { ...zone, equipArea: 0.5 } : zone
      ),
    }))

    expect(await checkOf(team)).toMatchObject({
      found: "0 of 1",
      problem: "ZN-02 is too small: its finished machines need 0.54 m².",
    })
    await expect(world.submitLayout(team)).rejects.toThrow()
  })

  it("keeps the version before it without the row", async () => {
    const team = await world.approvedLayout()

    await world.finishedMachine(team)
    await world.reopen(team, team.lecturer, minutes(21))
    await world.place(team, { "EQ-02": PLACED })
    await world.submitLayout(team, minutes(22))
    await world.approveLayout(team, minutes(23))

    const kept = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: SPACE_SLP, version: "1" },
    })

    expect(kept!.tool.fields.map(({ key }) => key)).not.toContain(
      FINISHED_MACHINES
    )
    expect(await world.rowsOf(team)).toMatchObject([{ machine: "EQ-02" }])
  })

  it("is not there at all without a finished machine", async () => {
    const team = await world.openLayout()
    const { tool, values, worked } = await world.slp(team)

    expect(tool.fields.map(({ key }) => key)).not.toContain(FINISHED_MACHINES)
    expect(values).not.toHaveProperty(FINISHED_MACHINES)
    expect(worked).not.toHaveProperty(FINISHED_MACHINES)
    expect(await checkOf(team)).toMatchObject({ found: "None" })

    for (const text of Object.values(await inFiles(team))) {
      expect(text).not.toContain(LABEL)
      expect(text).not.toContain(FINISHED_MACHINES)
    }

    await world.submitLayout(team)
    await world.approveLayout(team)

    const { payload } = (await world.records(team)).find(
      ({ toolId }) => toolId === SPACE_SLP
    )!

    expect(payload).not.toHaveProperty(FINISHED_MACHINES)
  })
})

describe("on the route Improving a process", () => {
  it("nothing was planned, and the row is there", async () => {
    const team = await world.existingLine()
    const { result } = (await world.listOf(team)).rows[0]!

    await world.finishedMachine(team, result.id)

    const page = await world.finishedPage(team, { resultId: result.id })

    expect(page.planned).toBeUndefined()
    expect(page.size).toMatchObject({ length: 820, width: 660 })
    expect(await world.rowsOf(team)).toMatchObject([{ machine: result.id }])
  })

  it("the request says nothing of a plan", async () => {
    const team = await world.existingLine()
    const { result } = (await world.listOf(team)).rows[0]!

    await world.submitLayout(team)
    await world.approveLayout(team)
    await world.finishedMachine(team, result.id)

    const [request] = await world.layoutRequests(team)

    expect(request!.reason).toMatch(
      /It measures 820 x 660 x 910 mm and weighs 57\.6 kg\.$/
    )
  })
})
