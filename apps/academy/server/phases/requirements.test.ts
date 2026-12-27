import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { refusal } from "@imhogen/engine/records/record-result"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { auditLog, toolRecords } from "@/db/schema"
import {
  ENV_REG_REQS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"

import { createReviewWorld, withCell, type Team } from "./testing"

vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const rowsOf = (payload: JsonObject, table = "requirements") =>
  z.array(z.record(z.string(), z.json())).parse(payload[table])

const idsIn = (payload: JsonObject, table?: string) =>
  rowsOf(payload, table).map(({ id }) => id)

const numbers = (from: number, to: number) =>
  Array.from(
    { length: to - from + 1 },
    (_, index) => `LP-${String(from + index).padStart(3, "0")}`
  )

const payloadOf = async (toolId: string) =>
  (await world.records(team)).find((record) => record.toolId === toolId)!
    .payload

// What the save of these rows is answered with.
const change = (toolId: string, next: (rows: JsonObject[]) => JsonObject[]) =>
  world
    .edit(team, team.kwaku, toolId, (payload) => ({
      ...payload,
      requirements: next(rowsOf(payload)),
    }))
    .then(
      ({ payload }) => idsIn(payload),
      (error: Error) => refusal(error)
    )

describe("the IDs of the requirements", () => {
  beforeEach(async () => {
    await world.save(team, team.kwaku, LIFE_PHASE_REQS, {
      requirements: Array.from({ length: 12 }, () => ({ status: "Draft" })),
    })
  })

  it("are given once: a removed one is never given again", async () => {
    expect(idsIn(await payloadOf(LIFE_PHASE_REQS))).toEqual(numbers(1, 12))

    const removed = [...numbers(1, 2), ...numbers(4, 12)]

    expect(
      await change(LIFE_PHASE_REQS, (rows) => rows.toSpliced(2, 1))
    ).toEqual(removed)
    expect(
      await change(LIFE_PHASE_REQS, (rows) => [...rows, { statement: "A" }])
    ).toEqual([...removed, "LP-013"])
    // Removed and added in two saves, and then in one.
    await change(LIFE_PHASE_REQS, (rows) => rows.slice(0, -1))
    expect(
      await change(LIFE_PHASE_REQS, (rows) => [...rows, { statement: "B" }])
    ).toEqual([...removed, "LP-014"])
    expect(
      await change(LIFE_PHASE_REQS, (rows) => [
        ...rows.slice(0, -1),
        { statement: "C" },
      ])
    ).toEqual([...removed, "LP-015"])
  })

  it("are neither changed, repeated nor invented by a save", async () => {
    const before = await payloadOf(LIFE_PHASE_REQS)

    const wrong = {
      status: "invalid",
      errors: [{ message: "The app gives these IDs. Reload the page." }],
    }

    for (const next of [
      (rows: JsonObject[]) => rows.with(11, { ...rows[11], id: "LP-099" }),
      (rows: JsonObject[]) => rows.with(11, { ...rows[11], id: "LP-011" }),
      (rows: JsonObject[]) => [...rows, { id: "LP-013" }],
    ]) {
      expect(await change(LIFE_PHASE_REQS, next)).toMatchObject(wrong)
    }

    expect(await payloadOf(LIFE_PHASE_REQS)).toEqual(before)
  })

  it("stay with their rows when these are sent in another order", async () => {
    await change(LIFE_PHASE_REQS, (rows) => [
      rows[1]!,
      rows[0]!,
      ...rows.slice(2),
    ])

    expect(
      rowsOf(await payloadOf(LIFE_PHASE_REQS))
        .slice(0, 3)
        .map(({ id }) => id)
    ).toEqual(["LP-002", "LP-001", "LP-003"])
  })

  it("keep their count without a line in the audit log", async () => {
    await change(LIFE_PHASE_REQS, (rows) => [...rows, { statement: "A" }])

    const fields = (
      await database
        .select({ field: auditLog.field })
        .from(auditLog)
        .innerJoin(toolRecords, eq(toolRecords.id, auditLog.recordId))
        .where(eq(toolRecords.toolId, LIFE_PHASE_REQS))
    ).map(({ field }) => field)

    expect((await payloadOf(LIFE_PHASE_REQS)).lastRequirement).toBe(13)
    expect(fields).toContain("payload.requirements")
    expect(fields).not.toContain("payload.lastRequirement")
  })
})

describe("picking requirements", () => {
  const offered = async () => {
    const live = await liveColumnOptionsOf(database, team.id, MASTER_SPEC)

    return live.get("specifications")!.get("sources")!
  }

  const wrongOf = async () =>
    (await world.view(team, team.kwaku)).screens.find(
      ({ toolId }) => toolId === MASTER_SPEC
    )!.wrong

  it("offers those saved now, while all are drafts, but none without a statement", async () => {
    expect(await offered()).toEqual([])

    await world.save(team, team.kwaku, SYSTEM_REQS, {
      requirements: [{ statement: "Accept tubers." }, { priority: "F" }],
    })
    await world.save(team, team.kwaku, ENV_REG_REQS, {
      requirements: [{ statement: "Use AISI 304." }],
    })
    expect(await offered()).toEqual([
      "SR-001: Accept tubers.",
      "ER-001: Use AISI 304.",
    ])
  })

  it("offers them too in review, and none of a record that is void", async () => {
    await world.submitted(team)
    expect(await offered()).toHaveLength(32)

    await database
      .update(toolRecords)
      .set({ state: "void" })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, ENV_REG_REQS)
        )
      )
    expect(await offered()).toHaveLength(24)
  })

  it("counts a picked one that was removed as a wrong answer, and picking another corrects it", async () => {
    await world.complete(team)
    expect(await wrongOf()).toBe(0)

    await world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) => ({
      ...payload,
      requirements: rowsOf(payload).toSpliced(2, 1),
    }))
    expect(await wrongOf()).toBe(1)
    // It stays where it was picked.
    expect(
      rowsOf(await payloadOf(MASTER_SPEC), "specifications")[2]!.sources
    ).toBe("LP-003")

    // Also counted beside an answer that is empty.
    await world.editUnit(team, team.kwaku, "")
    expect(await wrongOf()).toBe(2)
    await world.editUnit(team, team.kwaku, "kg/hr")

    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 2, { sources: "LP-004" })
    )
    expect(await wrongOf()).toBe(0)
  })

  it("counts a specification that was removed from under a conflict", async () => {
    await world.complete(team)
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) => ({
      ...payload,
      specifications: rowsOf(payload, "specifications").toSpliced(16, 1),
    }))
    expect(await wrongOf()).toBe(1)
  })
})

describe("a target", () => {
  it("loses the cells its comparison does not use, whatever a save sends", async () => {
    await world.complete(team)
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 3, { comparison: "At most" })
    )

    const [, , , diameter] = rowsOf(
      await payloadOf(MASTER_SPEC),
      "specifications"
    )

    expect(diameter).toMatchObject({ comparison: "At most", target: 40 })
    expect(diameter).not.toHaveProperty("upTo")
  })

  it("that is refused for the page is refused for the phase", async () => {
    await world.complete(team)
    await world.signAll(team)
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 3, { upTo: 40 })
    )

    const { screens, isReadyToSubmit } = await world.view(team, team.kwaku)

    expect(screens.find(({ toolId }) => toolId === MASTER_SPEC)!.wrong).toBe(1)
    expect(isReadyToSubmit).toBe(false)
  })
})
