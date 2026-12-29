import { afterEach, expect, it, vi } from "vitest"

import { chapters } from "./chapters"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loaded(mode: string) {
  vi.stubEnv("NODE_ENV", mode)
  vi.resetModules()

  const { allTools } = await import("@/workbooks")
  const { workbookTools } = await import("@/server/workbook-tools")
  const { gateOf } = await import("@/lib/gates")

  return {
    screens: allTools.flatMap(({ workbook, id }) =>
      workbook === "04H" ? [id] : []
    ),
    listed: workbookTools["04H"],
    checks: gateOf("04H").checks.map(({ id }) => id),
  }
}

it("has P8.1 before the ten chapters, and its checks before those of the thesis", async () => {
  const screens = ["04H-P8.1", ...chapters.map(({ id }) => `04H-${id}`)]

  expect(await loaded("test")).toEqual({
    screens,
    listed: screens,
    checks: ["G-8.1", "G-8.2", "T-1", "T-2"],
  })
})

it("has nothing in production until its last screen is built", async () => {
  expect(await loaded("production")).toEqual({
    screens: [],
    listed: undefined,
    checks: [],
  })
})
