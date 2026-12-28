import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { BUILD_SAFETY, MASTER_BOM, PROTO_KIT } from "@/lib/tool-id"
import { samplePartsDrawing } from "@/samples/parts"
import {
  layoutRecords,
  partsRecords,
  simulationRecords,
} from "@/scripts/db/peeler-answers"
import { sampleTests } from "@/scripts/db/sample-tests"
import { atKnust } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"
import { at } from "./testing-marks"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

const P5 = "02E"

const P6 = "02F"

type Handed = "02C" | "02D" | "02E" | "02F"

const by = {
  name: "Kwaku",
  email: "kwaku@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

const signers: Record<Handed, ("PL" | "DE" | "AN" | "CA" | "TE")[]> = {
  "02C": ["DE", "AN", "CA"],
  "02D": ["PL", "DE", "AN"],
  "02E": ["PL", "DE", "CA"],
  "02F": ["PL", "CA", "TE"],
}

async function submitPhaseOf(team: Team, workbook: Handed, now: Date) {
  await world.tickAll(team, team.kwaku, workbook)

  for (const role of signers[workbook]) {
    const actor =
      role === "PL" ? team.kwaku : role === "DE" ? team.esi : team.abena

    await world.sign(team, actor, role, { workbook })
  }

  await world.submit(team, team.kwaku, now, workbook)
}

async function handIn(team: Team, workbook: Handed, now: Date) {
  await submitPhaseOf(team, workbook, now)
  await world.approve(team, team.lecturer, { workbook, now })
}

// Phases stood in for as approved would make no marks, so all are really handed in. The
// sixth is open with every screen filled in and passed.
const readyInP6 = world.once(async () => {
  const made = await world.setUp()

  await database.insert(personProjectRoles).values(
    (["CA", "TE"] as const).map((role) => ({
      projectId: made.id,
      personId: made.abena,
      role,
    }))
  )
  await world.submitted(made)
  await world.approve(made, made.lecturer, { now: at(1) })
  await world.fillConcepts(made)
  await world.signAll(made, "02B")
  await world.submit(made, made.kwaku, at(2), "02B")
  await world.approve(made, made.lecturer, { workbook: "02B", now: at(3) })

  for (const [index, [workbook, records]] of (
    [
      ["02C", layoutRecords(by)],
      ["02D", simulationRecords(by)],
      ["02E", partsRecords(by)],
    ] as const
  ).entries()) {
    await fillScreens(
      database,
      { projectId: made.id, requestId: made.id, records },
      async () => made.kwaku
    )
    await handIn(made, workbook, at(4 + index))
  }

  await world.fillPrototype(made)
  await world.save(made, made.kwaku, "S6", sampleTests({}))

  return made
})

let team: Team

beforeEach(async () => {
  team = await readyInP6()
})

afterAll(async () => {
  await database.pool.end()
})

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const inRow =
  (table: string, id: string, cells: JsonObject) =>
  (payload: JsonObject): JsonObject => ({
    ...payload,
    [table]: tableOf(payload, table).map((row) =>
      row.id === id ? { ...row, ...cells } : row
    ),
  })

const checks = async () =>
  (await world.view(team, team.kwaku, P6)).checks
    .filter(({ id }) => id.startsWith("G-6."))
    .map(({ id, found, problem }) => [id, found, problem])

const totals = async (toolId: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId },
  }))!.worked

const PASSED = [
  ["G-6.1", "GHS 4,280", undefined],
  ["G-6.2", "6 of 6", undefined],
  ["G-6.3", "6 of 6", undefined],
  ["G-6.4", "41 h", undefined],
  ["G-6.5", "5 of 5", undefined],
  ["G-6.6", "5 of 5", undefined],
]

describe("the sixth phase", () => {
  it("counts a changed limit at once while open and in review, and keeps the old one once approved", async () => {
    await world.setLimit(team, "max_build_hours", "40")
    expect((await checks())[3]).toEqual([
      "G-6.4",
      "41 h",
      "The build took 41 h, 1 h over the maximum. Ask your supervisor to raise it.",
    ])
    await world.setLimit(team, "max_build_hours", "50")
    await submitPhaseOf(team, P6, at(9))
    await world.setLimit(team, "prototype_budget_cap", "4000")
    expect((await checks())[0]).toEqual([
      "G-6.1",
      "GHS 4,280",
      "The kits cost GHS 4,280, GHS 280 over the prototype budget cap.",
    ])
    await world.setLimit(team, "prototype_budget_cap", "4500")
    await world.approve(team, team.lecturer, { workbook: P6, now: at(10) })

    await world.setLimit(team, "prototype_budget_cap", "4000")
    await world.setLimit(team, "max_build_hours", "40")

    expect(await checks()).toEqual(PASSED)
    expect(await totals(PROTO_KIT)).toMatchObject({
      budgetCap: "GHS 4,500",
      budgetLeft: "GHS 220 left",
      maxHours: "50",
      hoursLeft: "9 h left",
    })
    expect(await totals(BUILD_SAFETY)).toMatchObject({
      powerOn: "Cleared for powered test",
    })
  })

  it("is marked when the approved parts list changes", async () => {
    await handIn(team, P6, at(9))
    await world.ask(team, team.kwaku, {
      workbook: P5,
      now: at(10),
      reason: "The guard got another name",
      screens: [MASTER_BOM],
    })
    await world.reopen(team, team.lecturer, at(10))
    await edit(
      MASTER_BOM,
      inRow("parts", "BOM-12", { name: "Welded belt guard" })
    )
    await handIn(team, P5, at(11))

    const { marks, state } = await world.view(team, team.kwaku, P6)

    expect(state).toBe("approved")
    expect(marks.open).toHaveLength(1)
    expect(marks.open[0]!.changes).toContainEqual(
      expect.objectContaining({
        field: "parts",
        screen: expect.objectContaining({ toolId: MASTER_BOM }),
        usedIn: expect.arrayContaining([PROTO_KIT, BUILD_SAFETY]),
      })
    )
  })

  it("saves a draft with wrong answers, and is not submitted with one", async () => {
    await world.tickAll(team, team.kwaku, P6)
    expect((await world.view(team, team.kwaku, P6)).isComplete).toBe(true)

    await edit(BUILD_SAFETY, (payload) => ({ ...payload, differs: "No" }))

    const { screens, isComplete } = await world.view(team, team.kwaku, P6)

    expect(screens.find(({ toolId }) => toolId === BUILD_SAFETY)!.wrong).toBe(1)
    expect(isComplete).toBe(false)
    expect(await refused(world.submit(team, team.kwaku, at(9), P6))).toBe(
      "This phase cannot be submitted yet."
    )
  })

  it("is not complete without its photos, or with a part that is not in the parts list", async () => {
    await world.tickAll(team, team.kwaku, P6)
    await edit(BUILD_SAFETY, (payload) => {
      const left = { ...payload }

      delete left.buildPhotos

      return left
    })
    expect((await world.view(team, team.kwaku, P6)).isComplete).toBe(false)

    await edit(BUILD_SAFETY, (payload) => ({
      ...payload,
      buildPhotos: samplePartsDrawing,
    }))
    expect((await world.view(team, team.kwaku, P6)).isComplete).toBe(true)
    await edit(PROTO_KIT, inRow("kits", "SRC-06", { parts: "BOM-14, BOM-99" }))
    expect((await world.view(team, team.kwaku, P6)).isComplete).toBe(false)
  })

  it("is typed in by students only", async () => {
    expect(
      await refused(
        world.save(team, team.lecturer, PROTO_KIT, { kits: [], steps: [] })
      )
    ).not.toBe("it was not refused")
  })
})
