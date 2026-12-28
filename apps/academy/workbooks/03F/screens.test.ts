import { afterEach, describe, expect, it, vi } from "vitest"

import { gateOf } from "@/lib/gates"
import { limitFieldsOf, limitsOfRoute } from "@/lib/project-limits"
import { LAYOUT_TRADE_OFF, SPACE_SLP } from "@/lib/tool-id"

const CHECKS = ["CHK-01", "CHK-02", "CHK-03", "CHK-04"]

describe("the gate of 03F", () => {
  it("has its checks, none of which may still fail, and its release rows", () => {
    const { checks, releases } = gateOf("03F")

    expect(checks.map(({ id }) => id)).toEqual(expect.arrayContaining(CHECKS))
    expect(checks.some(({ mayStillFail }) => mayStillFail)).toBe(false)
    expect(releases).toEqual(
      expect.arrayContaining([
        {
          id: "REL-01",
          deliverable: "P6.1 Space Allocation & Muther SLP Pack",
          owner: "CA",
        },
        {
          id: "REL-02",
          deliverable: "P6.2 From-To Flow & Layout Trade-Off Report",
          owner: "CA",
        },
        {
          id: "REL-03",
          deliverable: "Scaled Facility Layout CAD Drawing",
          owner: "CA",
        },
      ])
    )
  })
})

describe("the limit Minimum maintenance clearance", () => {
  it("is on both process routes only", () => {
    const has = (track: Parameters<typeof limitsOfRoute>[0]) =>
      limitsOfRoute(track).some(
        ({ key }) => key === "min_maintenance_clearance"
      )

    expect(has("AC-PR-A")).toBe(true)
    expect(has("AC-PR-B")).toBe(true)
    expect(has("AC-PD")).toBe(false)
    expect(has("AC-RD")).toBe(false)
  })

  it.each([
    ["0.5", true],
    ["5", true],
    ["1.35", true],
    ["0.4", false],
    ["5.1", false],
  ])("takes %s: %s", (value, isTaken) => {
    expect(
      limitFieldsOf("min_maintenance_clearance").safeParse({
        value,
        reason: "Agreed",
      }).success
    ).toBe(isTaken)
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each([
    ["production", []],
    ["test", [SPACE_SLP, LAYOUT_TRADE_OFF]],
  ])("(%s) the screens are %j", async (environment, screens) => {
    vi.stubEnv("NODE_ENV", environment)
    vi.resetModules()

    const { allTools } = await import("@/workbooks")
    const { workbookTools } = await import("@/server/workbook-tools")
    const gates = await import("@/lib/gates")

    expect(
      allTools.map(({ id }) => id).filter((id) => id.startsWith("03F-"))
    ).toEqual(screens)
    expect(workbookTools["03F"] ?? []).toEqual(screens)
    expect(gates.gateOf("03F").checks).toHaveLength(
      screens.length === 0 ? 0 : CHECKS.length
    )
  })
})
