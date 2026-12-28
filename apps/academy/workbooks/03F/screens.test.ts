import { afterEach, describe, expect, it, vi } from "vitest"

import { gateOf } from "@/lib/gates"
import { limitFieldsOf, limitsOfRoute } from "@/lib/project-limits"
import {
  CAPACITY_BASIS,
  DES_SIMULATION,
  DESIGN_BASIS,
  LAYOUT_TRADE_OFF,
  PROCESS_SEQUENCE,
  SPACE_SLP,
  TIME_STUDY,
} from "@/lib/tool-id"

const CHECKS = [
  "CHK-01",
  "CHK-02",
  "CHK-03",
  "CHK-04",
  "CHK-05",
  "CHK-06",
  "CHK-07",
]

describe("the gate of 03F", () => {
  it("is marked by every approved figure its simulation is compared on", () => {
    expect(gateOf("03F").uses).toEqual(
      [
        { tool: PROCESS_SEQUENCE, field: "steps" },
        { tool: CAPACITY_BASIS, field: "stations" },
        { tool: CAPACITY_BASIS, field: "shift" },
        { tool: CAPACITY_BASIS, field: "breaks" },
        { tool: CAPACITY_BASIS, field: "batch" },
        { tool: TIME_STUDY, field: "trials" },
        { tool: TIME_STUDY, field: "oee" },
        { tool: DESIGN_BASIS, field: "designBasis" },
      ].map((use) => ({ screen: DES_SIMULATION, ...use }))
    )
  })

  it("has its checks, none of which may still fail, and its release rows", () => {
    const { checks, releases, signsFor } = gateOf("03F")

    expect(checks.map(({ id }) => id)).toEqual(CHECKS)
    expect(checks.some(({ mayStillFail }) => mayStillFail)).toBe(false)
    expect(signsFor).toEqual({
      CA: "Space, hygiene, material flow and the layout drawing",
      AN: "DES calibration and scenarios",
      PL: "Phase completeness and readiness for P7",
    })
    expect(releases).toEqual([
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
        {
          id: "REL-04",
          deliverable: "P6.3 Calibrated DES Model & Scenario Report",
          owner: "AN",
        },
      ])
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

  it("has the three screens, seven checks and four release rows", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.resetModules()

    const screens = [SPACE_SLP, LAYOUT_TRADE_OFF, DES_SIMULATION]
    const { allTools } = await import("@/workbooks")
    const { workbookTools } = await import("@/server/workbook-tools")
    const gates = await import("@/lib/gates")

    expect(
      allTools.map(({ id }) => id).filter((id) => id.startsWith("03F-"))
    ).toEqual(screens)
    expect(workbookTools["03F"]).toEqual(screens)
    expect(gates.gateOf("03F").checks.map(({ id }) => id)).toEqual(CHECKS)
    expect(gates.gateOf("03F").releases).toHaveLength(4)
  })
})
