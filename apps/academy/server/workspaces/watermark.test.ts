import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createWorld, type People } from "@/server/projects/testing"

import { hasWatermark } from "./watermark"

const world = createWorld()

let who: People

let projectId: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
})

afterAll(async () => {
  await world.database.pool.end()
})

const DAY_MS = 24 * 60 * 60 * 1000

// A day as the plan's end is stored, so many days from today.
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

describe("whether the PDFs of a project have the watermark", () => {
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
      "Academy Free, with its own limit that allows clean PDFs",
      { plan: "academy_free", ownLimits: { pdfWithoutWatermark: true } },
      false,
    ],
    [
      "Capstone Pro, with its own limit that does not",
      { plan: "capstone_pro", ownLimits: { pdfWithoutWatermark: false } },
      true,
    ],
  ] as const)("%s", async (_name, workspace, expected) => {
    await world.setWorkspace(who.workspace, workspace)

    expect(await hasWatermark(world.database, projectId)).toBe(expected)
  })

  it("follows the project's workspace, not another one its leader has", async () => {
    const pro = await world.addWorkspace(who.kwaku, "Another")

    await world.setWorkspace(pro, { plan: "capstone_pro" })

    expect(await hasWatermark(world.database, projectId)).toBe(true)
  })
})
