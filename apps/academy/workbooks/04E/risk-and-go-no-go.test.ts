import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { liveValues, problemsIn } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitOf,
  limitsFrom,
  limitsOfRoute,
  type LimitsNow,
} from "@/lib/project-limits"
import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import "@/lib/tools"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "@/scripts/db/seed-feasibility"

import { FAILED, PASSED } from "../summary-table"
import {
  MITIGATED,
  OPEN_CRITICAL,
  SUBSYSTEM,
  SUPPLY_CHAIN,
  WHOLE_SYSTEM,
} from "./risk-tables"
import {
  downstreamScopeOf,
  feasibilityPoints,
  riskTotals,
} from "./verdict-points"
import {
  CONDITIONALLY_FEASIBLE,
  FEASIBLE,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "./verdicts"

type Phase = Record<string, JsonObject | undefined>

const rowsOf = z.array(z.record(z.string(), z.json()))

const LIMITS: LimitsNow = limitsFrom({ capex_ceiling: 265_000 })

const given = (toolId: string, values: JsonObject) =>
  withGivenIds(toolId, undefined, values)

const samplePhase = () => ({
  [REQS_AND_CONSTRAINTS]: given(REQS_AND_CONSTRAINTS, sampleRequirements),
  [SUBSYSTEMS_AND_TRL]: given(SUBSYSTEMS_AND_TRL, sampleSubsystems),
  [TRADE_STUDY_AND_SUPPLY]: given(TRADE_STUDY_AND_SUPPLY, sampleTradeStudy),
  [RISK_AND_GO_NO_GO]: given(RISK_AND_GO_NO_GO, sampleRiskAndDecision),
})

const editRow = (
  phase: Phase,
  toolId: string,
  table: string,
  id: string,
  patch: JsonObject
) => ({
  ...phase,
  [toolId]: {
    ...phase[toolId],
    [table]: rowsOf
      .parse(phase[toolId]?.[table])
      .map((row) => (row.id === id ? { ...row, ...patch } : row)),
  },
})

const check = (id: "CHK-04" | "CHK-05", records: Phase, limits = LIMITS) =>
  gateOf("04E")
    .checks.find((each) => each.id === id)!
    .run({ records, limits })

const point = (section: string, records: Phase, limits = LIMITS) =>
  feasibilityPoints({ records, limits }).find(
    (each) => each.section === section
  )!

const allMetPhase = () => {
  const phase = samplePhase()

  return {
    ...phase,
    [REQS_AND_CONSTRAINTS]: {
      ...phase[REQS_AND_CONSTRAINTS],
      requirements: rowsOf
        .parse(phase[REQS_AND_CONSTRAINTS]?.requirements)
        .map((row) => ({ ...row, status: "Met" })),
    },
    [TRADE_STUDY_AND_SUPPLY]: {
      ...phase[TRADE_STUDY_AND_SUPPLY],
      readiness: rowsOf
        .parse(phase[TRADE_STUDY_AND_SUPPLY]?.readiness)
        .map((row) => ({ ...row, status: "Verified" })),
    },
    [RISK_AND_GO_NO_GO]: {
      ...phase[RISK_AND_GO_NO_GO],
      verdict: FEASIBLE,
    },
  }
}

describe("P5.4 Risk & Go-No-Go live values and validation", () => {
  it("computes S x L scores, highest scores, critical count, summary and scope for the sample", () => {
    const phase = samplePhase()

    const shown = liveValues(RISK_AND_GO_NO_GO, phase[RISK_AND_GO_NO_GO]!, {
      records: phase,
      limits: LIMITS,
    })!

    const rows = rowsOf.parse(shown.risks)

    expect(rows.map(({ id, initScore, residScore }) => [id, initScore, residScore])).toEqual([
      ["RSK-01", "16", "6"],
      ["RSK-02", "10", "4"],
      ["RSK-03", "12", "6"],
      ["RSK-04", "12", "4"],
      ["RSK-05", "9", "4"],
      ["RSK-06", "6", "2"],
    ])
    expect(shown.highestInitialScore).toBe("16")
    expect(shown.highestResidualScore).toBe("6")
    expect(shown.criticalRisksOpen).toBe("0")
    expect(shown.downstreamScope).toBe("P6, then P7")
    expect(shown.summary).toEqual([
      {
        outcome: "6 of 6 met or conditional, 0 blockers",
        target: "At least 6 met or conditional, 0 blockers, none unverified",
        status: PASSED,
      },
      {
        outcome: "Average TRL 5.50, 6 gaps to close",
        target:
          "Average TRL at least 4.50, every gap has a test or bought part, 0 open gaps",
        status: PASSED,
      },
      {
        outcome: "SOL-01: GHS 245,000, 0.75 years",
        target: "CAPEX at most GHS 265,000, payback at most 2 years",
        status: PASSED,
      },
      {
        outcome: "5 of 5 passed",
        target: "At least 5 rows, all passed",
        status: PASSED,
      },
      {
        outcome: "Highest residual 6, 0 critical",
        target: "At least 6 risks, 0 critical open",
        status: PASSED,
      },
    ])
  })

  it("counts a critical risk with residual >= 12 once, also when Open Critical", () => {
    const byScore = editRow(samplePhase(), RISK_AND_GO_NO_GO, "risks", "RSK-01", {
      postS: 3,
      postL: 4,
      status: MITIGATED,
    })

    expect(
      riskTotals(byScore[RISK_AND_GO_NO_GO], byScore)
    ).toMatchObject({
      highestResidual: 12,
      criticalCount: 1,
      criticalIds: ["RSK-01"],
    })

    const both = editRow(byScore, RISK_AND_GO_NO_GO, "risks", "RSK-01", {
      status: OPEN_CRITICAL,
    })

    expect(riskTotals(both[RISK_AND_GO_NO_GO], both)).toMatchObject({
      highestResidual: 12,
      criticalCount: 1,
      criticalIds: ["RSK-01"],
    })
  })

  it("leaves unfinished rows out of the highest scores", () => {
    const phase = editRow(samplePhase(), RISK_AND_GO_NO_GO, "risks", "RSK-01", {
      mitigation: "",
      initS: 5,
      initL: 5,
      postS: 4,
      postL: 4,
    })

    // RSK-01 has 25 and 16, but is unfinished, so highest scores read RSK-03 (12 and 6).
    const totals = riskTotals(phase[RISK_AND_GO_NO_GO], phase)

    expect(totals.highestInitial).toBe(12)
    expect(totals.highestResidual).toBe(6)
    expect(totals.criticalCount).toBe(1)
  })

  it("flags an S or L outside whole numbers 1 to 5 and stays quiet on empty rows", () => {
    const message = "Enter a whole number from 1 to 5."

    expect(
      problemsIn(RISK_AND_GO_NO_GO, {
        risks: [
          { initS: 6, initL: 0, postS: 2.5, postL: -1 },
          {},
        ],
      })
    ).toEqual([
      { field: "risks", row: 0, column: "initS", message },
      { field: "risks", row: 0, column: "initL", message },
      { field: "risks", row: 0, column: "postS", message },
      { field: "risks", row: 0, column: "postL", message },
    ])

    expect(
      problemsIn(RISK_AND_GO_NO_GO, { risks: [{}, {}, {}, {}, {}, {}] })
    ).toEqual([])
  })

  it("requires no subsystem for Supply Chain or Whole System, and flags a removed subsystem", () => {
    const whole = editRow(samplePhase(), RISK_AND_GO_NO_GO, "risks", "RSK-06", {
      area: WHOLE_SYSTEM,
      subsystem: "",
    })

    expect(check("CHK-04", whole)).toEqual({ found: "6 risks" })

    const supply = editRow(samplePhase(), RISK_AND_GO_NO_GO, "risks", "RSK-06", {
      area: SUPPLY_CHAIN,
      subsystem: "",
    })

    expect(check("CHK-04", supply)).toEqual({ found: "6 risks" })

    const missingSub = editRow(
      samplePhase(),
      RISK_AND_GO_NO_GO,
      "risks",
      "RSK-06",
      { area: SUBSYSTEM, subsystem: "" }
    )

    expect(check("CHK-04", missingSub)).toEqual({
      found: "5 risks",
      problem: "Only 5 of 6 risks are complete.",
    })

    // Remove SUB-02 from P5.2: RSK-01 still picks SUB-02, so it is no longer complete.
    const removed = {
      ...samplePhase(),
      [SUBSYSTEMS_AND_TRL]: {
        ...samplePhase()[SUBSYSTEMS_AND_TRL],
        subsystems: rowsOf
          .parse(samplePhase()[SUBSYSTEMS_AND_TRL]?.subsystems)
          .filter(({ id }) => id !== "SUB-02"),
      },
    }

    expect(check("CHK-04", removed)).toEqual({
      found: "5 risks",
      problem: "Only 5 of 6 risks are complete.",
    })
  })

  it.each([
    [FEASIBLE, "P6, then P7"],
    [CONDITIONALLY_FEASIBLE, "P6, then P7"],
    [NOT_FEASIBLE, "Thesis only"],
    [
      TOO_LITTLE_EVIDENCE,
      "P6, or thesis only when time or budget is used up",
    ],
    ["", "-"],
    [undefined, "-"],
  ])("gives Target Downstream Scope for %s as %s", (verdict, scope) => {
    expect(downstreamScopeOf(verdict)).toBe(scope)
  })
})

describe("the five feasibility points and every test case", () => {
  it("judges Requirements for blockers, unverified rows and incomplete rows", () => {
    const blocker = editRow(
      samplePhase(),
      REQS_AND_CONSTRAINTS,
      "requirements",
      "REQ-02",
      { blocker: "Yes" }
    )

    expect(point("Requirements", blocker)).toMatchObject({
      status: FAILED,
      reason: "Blockers open: REQ-02.",
    })

    const notMet = editRow(
      samplePhase(),
      REQS_AND_CONSTRAINTS,
      "requirements",
      "REQ-04",
      { status: "Not Met" }
    )

    expect(point("Requirements", notMet)).toMatchObject({
      status: FAILED,
      reason: "Blockers open: REQ-04.",
    })

    const unverified = editRow(
      samplePhase(),
      REQS_AND_CONSTRAINTS,
      "requirements",
      "REQ-04",
      { status: "Unverified" }
    )

    expect(point("Requirements", unverified)).toMatchObject({
      status: FAILED,
      reason: "Not verified yet: REQ-04.",
    })

    const incomplete = editRow(
      samplePhase(),
      REQS_AND_CONSTRAINTS,
      "requirements",
      "REQ-01",
      { target: "" }
    )

    expect(point("Requirements", incomplete)).toMatchObject({
      status: FAILED,
      reason: "Not complete yet.",
    })
  })

  it("judges Subsystems & TRL on the boundary cases, Sim Only and Open gaps", () => {
    // SUB-06 current TRL = 1 -> average = (6+4+5+6+5+1)/6 = 4.5 -> passes.
    const atLimit = editRow(
      samplePhase(),
      SUBSYSTEMS_AND_TRL,
      "subsystems",
      "SUB-06",
      { current: 1 }
    )

    expect(point("Subsystems & TRL", atLimit)).toMatchObject({
      outcome: "Average TRL 4.50, 6 gaps to close",
      status: PASSED,
    })

    // Same + SUB-05 current TRL = 4 -> average = 26/6 = 4.333333 -> fails.
    const belowLimit = editRow(
      atLimit,
      SUBSYSTEMS_AND_TRL,
      "subsystems",
      "SUB-05",
      { current: 4 }
    )

    expect(point("Subsystems & TRL", belowLimit)).toMatchObject({
      outcome: "Average TRL 4.33, 6 gaps to close",
      status: FAILED,
      reason: "The average TRL is 4.33. It must be at least 4.50.",
    })

    // Subsystem with a gap routed to Sim Only -> fails.
    const simOnly = editRow(
      samplePhase(),
      SUBSYSTEMS_AND_TRL,
      "subsystems",
      "SUB-03",
      { path: "Sim Only" }
    )

    expect(point("Subsystems & TRL", simOnly)).toMatchObject({
      status: FAILED,
      reason: "Pick a test or a bought part for: SUB-03.",
    })

    // Subsystem with 0 gap on Sim Only -> passes.
    const noGapSimOnly = editRow(
      simOnly,
      SUBSYSTEMS_AND_TRL,
      "subsystems",
      "SUB-03",
      { current: 6, target: 6 }
    )

    expect(point("Subsystems & TRL", noGapSimOnly)).toMatchObject({
      status: PASSED,
    })

    // Open gap row -> fails.
    const openGap = editRow(
      samplePhase(),
      SUBSYSTEMS_AND_TRL,
      "gaps",
      "GAP-F01",
      { status: "Open" }
    )

    expect(point("Subsystems & TRL", openGap)).toMatchObject({
      status: FAILED,
      reason: "Open gaps: GAP-F01.",
    })
  })

  it("judges Cost & Payback on unset ceiling, CAPEX boundary, payback boundary and never pays back", () => {
    expect(
      point("Cost & Payback", samplePhase(), limitsFrom({}))
    ).toMatchObject({
      status: FAILED,
      reason: "The CAPEX ceiling is not set. Ask your supervisor to set it.",
    })

    // CAPEX = 265,000 passes; 270,000 fails by GHS 5,000.
    const exactCap = editRow(
      samplePhase(),
      REQS_AND_CONSTRAINTS,
      "approaches",
      "SOL-01",
      { capex: 265_000 }
    )

    expect(point("Cost & Payback", exactCap)).toMatchObject({
      status: PASSED,
    })

    const overCap = editRow(
      samplePhase(),
      REQS_AND_CONSTRAINTS,
      "approaches",
      "SOL-01",
      { capex: 270_000 }
    )

    expect(point("Cost & Payback", overCap)).toMatchObject({
      status: FAILED,
      reason: "SOL-01 costs GHS 5,000 more than the ceiling.",
    })

    // Fuel = 150 -> payback = 2.268519 -> fails.
    const slowPayback = editRow(
      samplePhase(),
      TRADE_STUDY_AND_SUPPLY,
      "costs",
      "SOL-01",
      { fuel: 150 }
    )

    expect(point("Cost & Payback", slowPayback)).toMatchObject({
      outcome: "SOL-01: GHS 245,000, 2.27 years",
      status: FAILED,
      reason: "SOL-01 pays back in 2.27 years. The most is 2.",
    })

    // Fuel = 195 -> savings 0 -> never pays back.
    const neverPaysBack = editRow(
      samplePhase(),
      TRADE_STUDY_AND_SUPPLY,
      "costs",
      "SOL-01",
      { fuel: 195 }
    )

    expect(point("Cost & Payback", neverPaysBack)).toMatchObject({
      outcome: "SOL-01: GHS 245,000, Never",
      status: FAILED,
      reason: "SOL-01 saves nothing, so it never pays back.",
    })
  })

  it("judges Local Readiness and Risks", () => {
    const notReady = editRow(
      samplePhase(),
      TRADE_STUDY_AND_SUPPLY,
      "readiness",
      "OPS-02",
      { status: "Unverified" }
    )

    expect(point("Local Readiness", notReady)).toMatchObject({
      outcome: "4 of 5 passed",
      status: FAILED,
      reason: "Not ready: OPS-02.",
    })

    const critical = editRow(samplePhase(), RISK_AND_GO_NO_GO, "risks", "RSK-01", {
      postS: 3,
      postL: 4,
      status: MITIGATED,
    })

    expect(point("Risks", critical)).toMatchObject({
      outcome: "Highest residual 12, 1 critical",
      status: FAILED,
      reason: "Critical risks open: RSK-01.",
    })
  })
})

describe("CHK-04 and CHK-05 with every verdict", () => {
  it("checks CHK-04 completeness for 6, fewer than 6 and an unfinished extra row", () => {
    expect(check("CHK-04", samplePhase())).toEqual({ found: "6 risks" })

    const five = {
      ...samplePhase(),
      [RISK_AND_GO_NO_GO]: {
        ...samplePhase()[RISK_AND_GO_NO_GO],
        risks: rowsOf.parse(samplePhase()[RISK_AND_GO_NO_GO]?.risks).slice(0, 5),
      },
    }

    expect(check("CHK-04", five)).toEqual({
      found: "5 risks",
      problem: "Only 5 of 6 risks are complete.",
    })

    const extra = {
      ...samplePhase(),
      [RISK_AND_GO_NO_GO]: {
        ...samplePhase()[RISK_AND_GO_NO_GO],
        risks: [
          ...rowsOf.parse(samplePhase()[RISK_AND_GO_NO_GO]?.risks),
          { id: "RSK-07", area: SUPPLY_CHAIN },
        ],
      },
    }

    expect(check("CHK-04", extra)).toEqual({
      found: "6 risks",
      problem: "Not complete yet: RSK-07.",
    })
  })

  it("fails CHK-05 when no verdict is picked", () => {
    const none = {
      ...samplePhase(),
      [RISK_AND_GO_NO_GO]: {
        ...samplePhase()[RISK_AND_GO_NO_GO],
        verdict: "",
      },
    }

    expect(check("CHK-05", none)).toEqual({
      found: "No verdict, 5 of 5 points pass",
      problem: "Pick a verdict on P5.4.",
    })
  })

  it("checks Conditionally Feasible against all five points", () => {
    expect(check("CHK-05", samplePhase())).toEqual({
      found: "Conditionally Feasible, 5 of 5 points pass",
    })

    const failing = editRow(
      samplePhase(),
      TRADE_STUDY_AND_SUPPLY,
      "costs",
      "SOL-01",
      { fuel: 195 }
    )

    expect(check("CHK-05", failing)).toEqual({
      found: "Conditionally Feasible, 4 of 5 points pass",
      problem: "SOL-01 saves nothing, so it never pays back.",
    })
  })

  it("checks Feasible for both the five points and any Conditional rows", () => {
    expect(check("CHK-05", allMetPhase())).toEqual({
      found: "Feasible, 5 of 5 points pass",
    })

    const withConditional = {
      ...samplePhase(),
      [RISK_AND_GO_NO_GO]: {
        ...samplePhase()[RISK_AND_GO_NO_GO],
        verdict: FEASIBLE,
      },
    }

    expect(check("CHK-05", withConditional)).toEqual({
      found: "Feasible, 5 of 5 points pass",
      problem:
        "Still conditional: REQ-02, REQ-04, REQ-05, OPS-03. Pick Conditionally Feasible.",
    })

    // When a point fails, the point's reason comes before conditional rows.
    const failingPoint = editRow(
      withConditional,
      REQS_AND_CONSTRAINTS,
      "requirements",
      "REQ-04",
      { status: "Not Met" }
    )

    expect(check("CHK-05", failingPoint)).toEqual({
      found: "Feasible, 4 of 5 points pass",
      problem: "Blockers open: REQ-04.",
    })
  })

  it.each([NOT_FEASIBLE, TOO_LITTLE_EVIDENCE])(
    "passes CHK-05 for %s with a note naming failing points or that all five pass",
    (verdict) => {
      const goodNumbers = {
        ...samplePhase(),
        [RISK_AND_GO_NO_GO]: {
          ...samplePhase()[RISK_AND_GO_NO_GO],
          verdict,
        },
      }

      expect(check("CHK-05", goodNumbers)).toEqual({
        found: `${verdict}, 5 of 5 points pass`,
        note: "All five points pass.",
      })

      const twoFail = editRow(
        editRow(goodNumbers, REQS_AND_CONSTRAINTS, "requirements", "REQ-04", {
          status: "Not Met",
        }),
        TRADE_STUDY_AND_SUPPLY,
        "readiness",
        "OPS-02",
        { status: "Unverified" }
      )

      expect(check("CHK-05", twoFail)).toEqual({
        found: `${verdict}, 3 of 5 points pass`,
        note: "Points that fail: Requirements, Local Readiness.",
      })

      // Also passes when the CAPEX ceiling is not set.
      expect(check("CHK-05", goodNumbers, limitsFrom({}))).toEqual({
        found: `${verdict}, 4 of 5 points pass`,
        note: "Points that fail: Cost & Payback.",
      })
    }
  )
})

describe("the two new limits for 04E", () => {
  it("are on the research route with their defaults, units and ranges", () => {
    const keys = limitsOfRoute("AC-RD").map(({ key }) => key)

    expect(keys).toEqual(
      expect.arrayContaining(["min_average_trl", "max_payback_years"])
    )
    expect(limitOf("min_average_trl")).toMatchObject({
      name: "Minimum average TRL",
      rule: "at_least",
      startsOn: 4.5,
      range: { from: 1, to: 9 },
    })
    expect(limitOf("max_payback_years")).toMatchObject({
      name: "Maximum payback",
      unit: "years",
      rule: "at_most",
      startsOn: 2,
      range: { from: 0.1, to: 30 },
    })
  })

  it.each([
    ["min_average_trl", "1", true],
    ["min_average_trl", "4.5", true],
    ["min_average_trl", "9", true],
    ["min_average_trl", "0.9", false],
    ["min_average_trl", "9.1", false],
    ["max_payback_years", "0.1", true],
    ["max_payback_years", "2", true],
    ["max_payback_years", "30", true],
    ["max_payback_years", "0", false],
    ["max_payback_years", "30.1", false],
  ])("take %s as %s: %s", (key, value, isTaken) => {
    expect(
      limitFieldsOf(key).safeParse({ value, reason: "Agreed in class." })
        .success
    ).toBe(isTaken)
  })
})
