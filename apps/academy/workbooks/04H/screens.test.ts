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
    releases: gateOf("04H").releases.map(({ id }) => id),
    signsFor: gateOf("04H").signsFor,
  }
}

// Production has all of it, so research works from sign-up to portfolio.
it.each(["production", "test"])(
  "has P8.1, P8.3 and the ten chapters in this order, with six checks and four release rows (%s)",
  async (mode) => {
    const screens = [
      "04H-P8.1",
      "04H-P8.3",
      ...chapters.map(({ id }) => `04H-${id}`),
      "04H-SLIDES",
    ]

    expect(screens).toHaveLength(13)
    expect(await loaded(mode)).toEqual({
      screens,
      listed: screens,
      checks: ["G-8.1", "G-8.2", "G-8.3", "G-8.4", "T-1", "T-2"],
      releases: ["REL-01", "REL-02", "REL-03", "REL-04"],
      signsFor: {
        PL: "Index, thesis and limits",
        DE: "Research questions, literature, proof of concept and handoffs",
        TE: "Calibration, comparison, feasibility and experiments",
      },
    })
  }
)
