import { afterEach, expect, it, vi } from "vitest"

import { chapters } from "./chapters"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it("production has the two screens, the ten chapters, five checks and three release rows of 03H, and nothing of an unfinished workbook", async () => {
  vi.stubEnv("NODE_ENV", "production")
  vi.resetModules()

  const { allTools } = await import("@/workbooks")

  const { inUse, inUseByWorkbook, workbookTools } =
    await import("@/server/workbook-tools")

  const { gateOf } = await import("@/lib/gates")

  const screens = [
    "03H-P8.1",
    "03H-P8.3",
    ...chapters.map(({ id }) => `03H-${id}`),
    "03H-SLIDES",
  ]

  const of = (workbook: string) =>
    allTools.flatMap((tool) => (tool.workbook === workbook ? [tool.id] : []))

  expect(screens).toHaveLength(13)
  expect(of("03H")).toEqual(screens)
  expect(workbookTools["03H"]).toEqual(screens)

  const { checks, releases, signsFor } = gateOf("03H")

  expect(checks.map(({ id }) => id)).toEqual([
    "G-8.1",
    "G-8.2",
    "G-8.3",
    "T-1",
    "T-2",
  ])
  expect(
    releases.map(({ id, deliverable, owner }) => [id, deliverable, owner])
  ).toEqual([
    ["REL-01", "Process package index and tag parity audit", "PL"],
    ["REL-02", "Thesis report, CH-01 to CH-10", "PL"],
    ["REL-03", "Approved work and data of every earlier phase", "CA"],
  ])
  expect(signsFor).toEqual({
    PL: "Tag parity, hours and thesis",
    DE: "Process, equipment and work instructions",
    AN: "Capacity or utilities, hazards and simulation",
  })

  // A stand-in for a workbook that still misses screens.
  expect(inUse(screens, ["U-1"])).toEqual(screens)
  expect(
    inUseByWorkbook<Record<string, string[]>>(
      { finished: screens },
      { unfinished: ["U-1"] }
    )
  ).toEqual({ finished: screens })
})
