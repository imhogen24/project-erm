import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createWorld, type People } from "@/server/projects/testing"

import {
  hasThesisWatermark,
  owesClosingFee,
  unlockCleanCopy,
} from "./clean-copy"

const world = createWorld()

const { database } = world

let who: People

let projectId: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
})

afterAll(async () => {
  await database.pool.end()
})

const DAY_MS = 24 * 60 * 60 * 1000

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

const unlock = (now?: Date) =>
  database.transaction((transaction) =>
    unlockCleanCopy(transaction, projectId, now)
  )

const unlockedAt = async () =>
  (await world.detailsOf(projectId)).cleanCopyUnlockedAt

describe("whether the thesis has the watermark", () => {
  it.each([
    ["Academy Free", { plan: "academy_free" }, true],
    ["Capstone Pro", { plan: "capstone_pro" }, false],
    ["Studio AI", { plan: "studio_ai", planEndsOn: inDays(30) }, false],
    [
      "Capstone Pro, on its last day",
      { plan: "capstone_pro", planEndsOn: inDays(0) },
      false,
    ],
    [
      "Capstone Pro that ended yesterday",
      { plan: "capstone_pro", planEndsOn: inDays(-1) },
      true,
    ],
    [
      "Academy Free, with its own limit for clean PDFs of screens",
      { plan: "academy_free", ownLimits: { pdfWithoutWatermark: true } },
      true,
    ],
    [
      "Academy Free, with its own limit that says no closing fee",
      { plan: "academy_free", ownLimits: { paysClosingFee: false } },
      false,
    ],
  ] as const)("%s", async (_name, workspace, expected) => {
    await world.setWorkspace(who.workspace, workspace)

    expect(await hasThesisWatermark(database, projectId)).toBe(expected)
    expect(await owesClosingFee(database, projectId)).toBe(expected)
  })

  it("follows the project's workspace, not another one its leader has", async () => {
    const pro = await world.addWorkspace(who.kwaku, "Another")

    await world.setWorkspace(pro, { plan: "capstone_pro" })

    expect(await hasThesisWatermark(database, projectId)).toBe(true)
  })
})

describe("unlocking the clean copy", () => {
  it("takes the watermark off a free project for good, and keeps the first moment", async () => {
    const first = new Date("2027-04-24T10:00:00Z")

    expect(await unlockedAt()).toBeNull()
    await unlock(first)
    expect(await hasThesisWatermark(database, projectId)).toBe(false)

    await unlock(new Date("2027-05-01T10:00:00Z"))
    expect(await unlockedAt()).toEqual(first)

    // Whatever the plan is now.
    await world.setWorkspace(who.workspace, {
      plan: "capstone_pro",
      planEndsOn: inDays(-1),
    })
    expect(await hasThesisWatermark(database, projectId)).toBe(false)
  })
})
