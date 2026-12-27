import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { BELIEVE_AND_PUGH } from "@/lib/tool-id"
import { withCell, type Team } from "@/server/phases/testing"

import { createThesisWorld, PUGH } from "./testing-review"

// Each test takes the second phase through a change.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createThesisWorld()

const { stands, handOver, write, unread } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

describe("an approved phase that changes", () => {
  it("takes back the approval of a chapter that uses what differs, and says which phase", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await write("CH-02")
    await world.pass("CH-04")
    await world.pass("CH-02")

    await world.changeP2(40)

    expect(await stands("CH-04")).toEqual(["drafting", "changed", "P2"])
    expect(await stands("CH-02")).toEqual(["ready", "approved"])
  })

  it("changes nothing while it is open, nor when no part the chapter uses differs", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await world.pass("CH-04")

    await world.changeP2(40, async () => {
      expect(await stands("CH-04")).toEqual(["ready", "approved"])
      // Another table of the same screen, which the chapter does not use.
      await world.edit(team, team.kwaku, BELIEVE_AND_PUGH, (payload) =>
        withCell(payload, "risks", 0, { risk: "The belt slips when wet" })
      )
      expect(await stands("CH-04")).toEqual(["ready", "approved"])
    })

    const { chapters } = await world.page()

    expect(chapters[3]!.work[0]!.version).toBe(2)
    expect(await stands("CH-04")).toEqual(["ready", "approved"])
  })

  it("takes back a hand-over, whose line in the bell is then read", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await write("CH-02")
    await handOver("CH-04")
    await handOver("CH-02")

    await world.changeP2(40)

    expect(await stands("CH-04")).toEqual(["drafting", undefined])
    expect(
      (await unread("chapter_handed_over")).map(({ title }) => title)
    ).toEqual(["CH-02 of Peeler is ready for your review"])
  })
})
