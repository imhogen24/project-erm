import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { Team } from "@/server/phases/testing"
import { sampleEquipment } from "@/scripts/db/seed-equipment"
import { EQUIPMENT_LIST } from "@/lib/tool-id"
import { linkedPath } from "@/lib/project-paths"

import { BUY, createLinkedWorld, CUSTOM, PEELER } from "./testing"

// Each test takes a project through several approvals.
vi.setConfig({ testTimeout: 40_000 })

const world = createLinkedWorld()

const { database, startOne, shownOf, listOf } = world

let team: Team

beforeEach(async () => {
  team = await world.openLine()
})

afterAll(async () => {
  await database.pool.end()
})

const approve = async () => {
  await world.save(team, team.kwaku, EQUIPMENT_LIST, sampleEquipment)
  await world.submitList(team)
  await world.approveList(team)
}

const ids = async () => (await shownOf(team)).map(([id]) => id)

const readyLines = async (personId = team.kwaku) =>
  (await world.bellOf(personId)).filter(({ kind }) => kind === "results_ready")

const CHANGING = "P4 is open for a change. It must be approved again first."

describe("the results of a phase", () => {
  it("are none while it is open or in review for the first time, then those approved", async () => {
    expect(await listOf(team)).toEqual({
      rows: [],
      started: 0,
      whyNone: undefined,
    })

    await world.save(team, team.kwaku, EQUIPMENT_LIST, sampleEquipment)
    expect(await ids()).toEqual([])

    await world.submitList(team)
    expect(await ids()).toEqual([])

    await world.approveList(team)
    expect(await shownOf(team)).toEqual([
      ["EQ-02", "waiting", true],
      ["EQ-05", "waiting", true],
      ["EQ-07", "waiting", true],
    ])
    expect((await listOf(team)).rows[0]).toMatchObject({
      result: { name: PEELER, track: "AC-PD" },
      phase: { number: 4, name: "Equipment and utilities" },
      version: 1,
      isGone: false,
    })
  })

  it("are those from before a change while it is worked on and reviewed, and none can start", async () => {
    await approve()
    await world.reopenList(team)
    await world.editMachine(team, 4, { route: BUY })

    const before = ["EQ-02", "EQ-05", "EQ-07"].map((id) => [
      id,
      "waiting",
      false,
    ])

    expect(await shownOf(team)).toEqual(before)
    expect((await listOf(team)).whyNone).toBe(CHANGING)
    await expect(startOne(team)).rejects.toThrow(CHANGING)

    await world.submitList(team, world.minutes(3))
    expect(await shownOf(team)).toEqual(before)
    expect((await listOf(team)).rows[1]).toMatchObject({ version: 1 })

    await world.approveList(team, world.minutes(4))
    expect(await shownOf(team)).toEqual([
      ["EQ-02", "waiting", true],
      ["EQ-07", "waiting", true],
    ])
    expect((await listOf(team)).rows[0]).toMatchObject({ version: 2 })
    await expect(startOne(team, "EQ-05")).rejects.toThrow(
      "EQ-05 is no longer in the approved work. Reload the page."
    )
    expect(await world.formOf(team, "EQ-05")).toEqual({
      refused: "EQ-05 is no longer in the approved work. Reload the page.",
    })
  })

  it("keep one that has a project, at its place, once the approved work names it no more", async () => {
    await approve()

    const press = await startOne(team, "EQ-05")

    await world.approveWithoutPress(team)
    expect(await shownOf(team)).toEqual([
      ["EQ-02", "waiting", false],
      ["EQ-05", "started", false],
      ["EQ-07", "waiting", false],
    ])

    const { rows } = await listOf(team)

    expect(rows.map(({ isGone }) => isGone)).toEqual([false, true, false])
    expect(rows[1]!.result.name).toBe("Automated Hydraulic Dewatering Press")

    // Closed early, it would wait, and there is nothing to wait for any more.
    await world.closeEarly(press, team.kwaku)
    expect(await ids()).toEqual(["EQ-02", "EQ-07"])
  })
})

describe("the status of a result", () => {
  it("follows the status of its project", async () => {
    await approve()
    await expect(listOf(team).then(({ started }) => started)).resolves.toBe(0)

    const peeler = await startOne(team)

    const seen = async () => {
      const { rows, started } = await listOf(team)

      return [rows[0]!.status, started, rows[0]!.linked?.state]
    }

    expect(await seen()).toEqual(["started", 1, "setting_up"])
    expect((await listOf(team)).rows[0]).toMatchObject({
      linked: { projectId: peeler, title: PEELER, code: "IGA-2026-002" },
      mayOpen: true,
    })

    await world.setStatus(peeler, "on_hold")
    expect((await seen())[0]).toBe("started")
    await world.setStatus(peeler, "completed")
    expect((await seen()).slice(0, 2)).toEqual(["finished", 1])
    await expect(startOne(team)).rejects.toThrow(
      "EQ-02 has already started a project."
    )
    await world.setStatus(peeler, "active")
    await world.closeEarly(peeler, team.kwaku)
    expect(await seen()).toEqual(["waiting", 0, undefined])

    // It can start again, as another project.
    const again = await startOne(team)

    expect(again).not.toBe(peeler)
    expect((await listOf(team)).rows[0]!.linked!.projectId).toBe(again)
    expect(await world.links()).toHaveLength(2)
  })
})

describe("who is told of results", () => {
  it("is the leader alone, once the phase is approved", async () => {
    await world.quiet()
    await approve()

    expect(await readyLines()).toEqual([
      {
        kind: "results_ready",
        title: "3 results can start a linked project",
        text: "HQCF Cassava Flour Line",
        path: linkedPath(team.id),
      },
    ])
    expect(await readyLines(team.esi)).toEqual([])
    expect(await readyLines(team.lecturer)).toEqual([])
  })

  it("is nobody when no result is there, or none can start", async () => {
    await world.save(team, team.kwaku, EQUIPMENT_LIST, {
      equipment: [
        {
          name: "Pump",
          duty: "2 bar",
          material: "AISI 304 SS",
          unitPower: 2,
          route: BUY,
        },
      ],
    })
    await world.submitList(team)
    await world.approveList(team)

    expect(await readyLines()).toEqual([])
  })

  it("is the leader again after a change only when a result is new", async () => {
    await approve()
    await world.quiet()
    await world.approveWithoutPress(team)
    expect(await readyLines()).toEqual([])

    await world.ask(team, team.kwaku, {
      workbook: "03D",
      screens: [EQUIPMENT_LIST],
      now: world.minutes(5),
    })
    await world.reopen(team, team.lecturer, world.minutes(6))
    await world.editMachine(team, 3, { route: CUSTOM })
    await world.submitList(team, world.minutes(7))
    await world.approveList(team, world.minutes(8))

    expect(await readyLines()).toMatchObject([
      { title: "3 results can start a linked project" },
    ])
  })
})

describe("who reads the list", () => {
  it("is everyone on the project, and only the leader has Start", async () => {
    await approve()

    const starts = async (actor: string) =>
      (await listOf(team, actor)).rows.map(({ start }) => start !== undefined)

    expect(await starts(team.kwaku)).toEqual([true, true, true])

    for (const reader of [team.esi, team.lecturer]) {
      expect(await starts(reader)).toEqual([false, false, false])
      await expect(world.formOf(team, "EQ-02", reader)).rejects.toThrow(
        "Page not found"
      )
    }

    // Someone else, and IMHOGEN's staff.
    for (const stranger of [team.abena, team.ama]) {
      await expect(listOf(team, stranger)).rejects.toThrow("Page not found")
      await expect(world.formOf(team, "EQ-02", stranger)).rejects.toThrow(
        "Page not found"
      )
    }
  })

  it("opens a linked project only for someone with a role on it", async () => {
    await approve()

    await startOne(team, "EQ-02", { students: [] })

    expect((await listOf(team, team.esi)).rows[0]).toMatchObject({
      mayOpen: false,
      linked: { title: PEELER },
    })
    expect((await listOf(team)).rows[0]!.mayOpen).toBe(true)
  })

  it("is nobody on a route that gives none", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const design = await world.start(team.kwaku, team.workspace)

    await expect(listOf({ ...team, id: design })).rejects.toThrow(
      "Page not found"
    )
  })
})
