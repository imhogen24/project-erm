import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { toolRecords } from "@/db/schema"
import { DESIGN_BRIEF, TRANSFORMATION } from "@/lib/tool-id"
import { createMinutesWorld } from "@/server/minutes/testing"
import { refused, type Team } from "@/server/phases/testing"

import { readCommandExtras } from "./read-command-extras"

vi.setConfig({ testTimeout: 40_000 })

const world = createMinutesWorld()

const { database, ctx, joinAs, startMinutes } = world

let team: Team

const read = (actor: string, projectId = team.id) =>
  readCommandExtras({ ctx: ctx(actor), input: { projectId } })

const recordIn = async (toolId: string) => {
  const [record] = await database
    .insert(toolRecords)
    .values({ projectId: team.id, toolId })
    .returning({ id: toolRecords.id })

  return record!.id
}

const recordsOf = async (actor: string) =>
  new Map(
    (await read(actor)).records.map(({ toolId, recordId }) => [
      toolId,
      recordId,
    ])
  )

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

describe("what the command menu reads", () => {
  it("is refused as not found to someone with no role on the project", async () => {
    expect(await refused(read(team.yaw))).toBe("Page not found")
    expect(await refused(read(team.kwaku, "demo"))).toBe("Page not found")
  })

  it("has the draft of minutes for a student and none for an observer", async () => {
    const id = await startMinutes(team, team.kwaku, { title: "Bearing check" })
    const observer = await joinAs(team, "Yaa Observer", "Observer")

    expect((await read(team.kwaku)).minutes).toEqual([
      expect.objectContaining({ id, title: "Bearing check", state: "draft" }),
    ])
    expect(JSON.stringify(await read(observer))).not.toContain(id)
  })

  it("has the record of an open screen, and none that is void or in a phase that has not opened", async () => {
    // Left behind by an earlier route.
    const shut = await recordIn(TRANSFORMATION)
    const before = (await recordsOf(team.kwaku)).get(DESIGN_BRIEF)

    if (before) {
      await database
        .update(toolRecords)
        .set({ state: "void" })
        .where(eq(toolRecords.id, before))
    }

    expect((await recordsOf(team.kwaku)).has(DESIGN_BRIEF)).toBe(false)

    const id = await recordIn(DESIGN_BRIEF)
    const records = await recordsOf(team.kwaku)

    expect(records.get(DESIGN_BRIEF)).toBe(id)
    expect([...records.values()]).not.toContain(shut)
  })
})
