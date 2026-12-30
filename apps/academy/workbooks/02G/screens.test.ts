import { afterEach, describe, expect, it, vi } from "vitest"

import { usesOf } from "@/server/phases/phase-uses"

import { chapters } from "./chapters"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("in production", () => {
  it("has the two screens, the ten chapters, six checks and five release rows of 02G, and nothing of an unfinished workbook", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.resetModules()

    const { allTools } = await import("@/workbooks")

    const { inUse, inUseByWorkbook, workbookTools } =
      await import("@/server/workbook-tools")

    const { gateOf } = await import("@/lib/gates")

    const screens = [
      "02G-P7.1",
      "02G-P7.3",
      ...chapters.map(({ id }) => `02G-${id}`),
      "02G-SLIDES",
    ]

    const of = (workbook: string) =>
      allTools.flatMap((tool) => (tool.workbook === workbook ? [tool.id] : []))

    expect(screens).toHaveLength(13)
    expect(of("02G")).toEqual(screens)
    expect(workbookTools["02G"]).toEqual(screens)

    const { checks, releases, signsFor } = gateOf("02G")

    expect(checks.map(({ id }) => id)).toEqual([
      "G-7.1",
      "G-7.2",
      "G-7.3",
      "G-7.4",
      "T-1",
      "T-2",
    ])
    expect(
      releases.map(({ id, deliverable, owner }) => [id, deliverable, owner])
    ).toEqual([
      ["REL-01", "Approved technical data package, P1 to P6", "PL"],
      ["REL-02", "Thesis report, CH-01 to CH-10", "PL"],
      ["REL-03", "Final defence slides", "PL / DE"],
      [
        "REL-04",
        "Rev B 3D CAD, STEP and DXF files, and costed parts list",
        "CA",
      ],
      ["REL-05", "Hours log, and portfolio ready to be made", "PL"],
    ])
    expect(signsFor).toEqual({
      PL: "Approved work of P1 to P6, and the thesis",
      DE: "Rev B prototype, its tests and change orders",
      CA: "Assembly tree, parts list and drawings",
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
})

describe("the last phase", () => {
  it("is marked when the plan of P2.2 changes", async () => {
    await import("@/lib/tools")

    expect(usesOf("02G")).toContainEqual({
      screen: "02G-P7.3",
      tool: "02A-P2.2",
      field: "cycles",
    })
  })
})
