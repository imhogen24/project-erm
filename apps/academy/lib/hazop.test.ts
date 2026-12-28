import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { headingOf } from "@imhogen/ui/lib/headings"
import { afterEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import {
  CLOSE_HIGH_RISK,
  hazardsOf,
  hazopTagTexts,
  riskScoreOf,
  riskTierOf,
  safetyLayersOf,
  safetyLayerTagTexts,
  uncoveredHazardsOf,
  WORSE_LIKELIHOOD,
  WORSE_SEVERITY,
} from "@/lib/hazop"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleControlLimits } from "@/scripts/db/seed-controls"
import { sampleSchedule } from "@/scripts/db/seed-equipment"
import { sampleHazop, sampleSafetyClosure } from "@/scripts/db/seed-hazop"
import {
  completeInstruments,
  sampleInstruments,
} from "@/scripts/db/seed-instruments"
import { gate } from "@/workbooks/03E/gate"
import { hazopMatrix } from "@/workbooks/03E/hazop-matrix"
import {
  CRITICAL,
  HAZARDS,
  HIGH,
  IN_REVIEW,
  LOW,
  MEDIUM,
  NOT_YET,
  PASSED,
  PENDING,
  PHASE_SUMMARY,
  SIS_LAYERS,
} from "@/workbooks/03E/hazop-tables"
import { INSTRUMENTS, MACHINES, SHEETS } from "@/workbooks/03E/instrument-tables"
import { safetyClosure } from "@/workbooks/03E/safety-closure"

const file = "file:00000000-0000-4000-8000-000000000001"

const drawing = { scene: file, image: file }

const machines = tableOf(sampleSchedule, "equipment").map((row, index) => ({
  ...row,
  id: `EQ-${String(index + 1).padStart(2, "0")}`,
}))

const withMachines = (values: JsonObject): JsonObject => {
  const given = withGivenIds(INSTRUMENT_PID, undefined, values)

  return {
    ...given,
    [MACHINES]: machines,
    [SHEETS]: tableOf(given, SHEETS).map((row) => ({ ...row, drawing })),
  }
}

const controls = withGivenIds(CONTROL_LIMITS, undefined, sampleControlLimits)

const samplePid = withMachines(sampleInstruments)

const completePid = withMachines(completeInstruments)

const hazop = withGivenIds(HAZOP_MATRIX, undefined, sampleHazop)

const closure = withGivenIds(SAFETY_CLOSURE, undefined, sampleSafetyClosure)

const withHazardRow = (id: string, cells: JsonObject): JsonObject => ({
  ...hazop,
  [HAZARDS]: tableOf(hazop, HAZARDS).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const withLayerRow = (id: string, cells: JsonObject): JsonObject => ({
  ...closure,
  [SIS_LAYERS]: tableOf(closure, SIS_LAYERS).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const sampleRecords = (
  overrides: Partial<Record<string, JsonObject | undefined>> = {}
) => ({
  [CONTROL_LIMITS]: controls,
  [INSTRUMENT_PID]: samplePid,
  [HAZOP_MATRIX]: hazop,
  [SAFETY_CLOSURE]: closure,
  ...overrides,
})

const check = (
  id: string,
  records: Record<string, JsonObject | undefined> = sampleRecords()
) =>
  gate.checks.find((each) => each.id === id)!.run({
    records,
    limits: startingLimits,
  })

describe("risk scoring and tiers", () => {
  it("works out every hazard of the sample", () => {
    const rows = hazardsOf(hazop)

    expect(
      rows.map(({ id, initS, initL, initRisk, initTier, resS, resL, resRisk, resTier }) => [
        id,
        initS,
        initL,
        initRisk,
        initTier,
        resS,
        resL,
        resRisk,
        resTier,
      ])
    ).toEqual([
      ["HAZ-01", 3, 3, 9, MEDIUM, 2, 1, 2, LOW],
      ["HAZ-02", 5, 3, 15, CRITICAL, 5, 1, 5, MEDIUM],
      ["HAZ-03", 4, 3, 12, HIGH, 3, 1, 3, LOW],
      ["HAZ-04", 4, 2, 8, MEDIUM, 3, 1, 3, LOW],
      ["HAZ-05", 5, 3, 15, CRITICAL, 4, 1, 4, LOW],
      ["HAZ-06", 5, 2, 10, HIGH, 4, 1, 4, LOW],
      ["HAZ-07", 3, 3, 9, MEDIUM, 2, 1, 2, LOW],
      ["HAZ-08", 3, 4, 12, HIGH, 2, 2, 4, LOW],
    ])
  })

  it.each([
    [1, 1, 1, LOW],
    [2, 2, 4, LOW],
    [5, 1, 5, MEDIUM],
    [3, 3, 9, MEDIUM],
    [5, 2, 10, HIGH],
    [4, 3, 12, HIGH],
    [5, 3, 15, CRITICAL],
    [5, 5, 25, CRITICAL],
  ])("scores %i × %i = %i as %s", (s, l, score, tier) => {
    expect(riskScoreOf(String(s), String(l))).toBe(score)
    expect(riskTierOf(score)).toBe(tier)
  })

  it("shows - while either severity or likelihood is empty", () => {
    const partial = withHazardRow("HAZ-01", { initL: "", resS: "" })
    const live = liveValues(HAZOP_MATRIX, partial)!
    const row = tableOf(live, HAZARDS)[0]!

    expect(row).toEqual({
      initRisk: "-",
      initTier: "-",
      resRisk: "-",
      resTier: "-",
    })
  })
})

describe("P5.3 live totals and cell rules", () => {
  it("works out the totals of the sample, and stays quiet on empty rows", () => {
    expect(liveValues(HAZOP_MATRIX, hazop)).toMatchObject({
      hazardsCount: "8",
      initHighCritical: "5",
      resHighCritical: "0",
      maxResSeverity: "5",
      notClosed: "0",
    })
    expect(problemsIn(HAZOP_MATRIX, hazop)).toEqual([])

    const empty: JsonObject = {
      [HAZARDS]: Array.from({ length: 8 }, () => ({ status: "Open" })),
    }

    expect(liveValues(HAZOP_MATRIX, empty)).toMatchObject({
      hazardsCount: "0",
      initHighCritical: "0",
      resHighCritical: "0",
      maxResSeverity: "-",
      notClosed: "0",
    })
    expect(typedProblems(HAZOP_MATRIX, empty, hazopMatrix)).toEqual([])
  })

  it.each([
    [HAZOP_MATRIX, hazopMatrix, hazop, HAZARDS, 8],
    [SAFETY_CLOSURE, safetyClosure, closure, SIS_LAYERS, 5],
  ])("asks for the least rows of %s", (toolId, tool, values, table, least) => {
    const problemsWith = (count: number) =>
      typedProblems(
        toolId,
        { ...values, [table]: tableOf(values, table).slice(0, count) },
        tool
      )

    const tooFew = { field: table, message: `Add at least ${least} rows.` }

    expect(problemsWith(least - 1)).toContainEqual(tooFew)
    expect(problemsWith(least)).not.toContainEqual(tooFew)
  })

  it("flags closing a high or critical risk, and a safeguard that makes risk worse", () => {
    const highLeft = withHazardRow("HAZ-05", { resL: "3" })

    expect(tableOf(liveValues(HAZOP_MATRIX, highLeft)!, HAZARDS)[4]).toEqual({
      initRisk: "15",
      initTier: CRITICAL,
      resRisk: "12",
      resTier: HIGH,
    })
    expect(liveValues(HAZOP_MATRIX, highLeft)).toMatchObject({
      resHighCritical: "1",
    })
    expect(problemsIn(HAZOP_MATRIX, highLeft)).toEqual([
      { field: HAZARDS, row: 4, column: "status", message: CLOSE_HIGH_RISK },
    ])

    const worseL = withHazardRow("HAZ-05", { resL: "4", status: "Open" })

    expect(problemsIn(HAZOP_MATRIX, worseL)).toEqual([
      { field: HAZARDS, row: 4, column: "resL", message: WORSE_LIKELIHOOD },
    ])

    const worseS = withHazardRow("HAZ-01", { resS: "4", status: "Open" })

    expect(problemsIn(HAZOP_MATRIX, worseS)).toEqual([
      { field: HAZARDS, row: 0, column: "resS", message: WORSE_SEVERITY },
    ])
  })
})

describe("tags named in the hazard study and SIS table", () => {
  it("lists tags from P5.1, P5.3 and P5.4 once each with every row that names them", () => {
    expect(hazopTagTexts(hazop)).toContainEqual({
      name: "HAZ-03",
      text: "IT-201/401 >15.5 A trip + TT-401 >75 °C + magnet",
    })
    expect(safetyLayerTagTexts(closure)).toContainEqual({
      name: "SIS-02",
      text: "Flash Dryer Over-Temp Fuel Shutoff (TT-701 -> XV-701)",
    })

    const pidLive = liveValues(INSTRUMENT_PID, samplePid, {
      limits: startingLimits,
      records: sampleRecords(),
    })!

    expect(pidLive.orphansNamed).toBe(
      "IT-401 (INT-03, HAZ-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)"
    )

    expect(check("CHK-05")).toEqual({
      found: "4 do not match",
      problem:
        "Named, but not in the index: IT-401 (INT-03, HAZ-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04).",
    })

    const extraTag = withLayerRow("SIS-01", {
      requirement: "Check LT-901 trip",
      method: "Loop test LT-901 and PT-902",
    })

    const withExtra = withHazardRow("HAZ-01", {
      causeConsequence: "Sensor LT-901 fails",
    })

    expect(
      check(
        "CHK-05",
        sampleRecords({
          [INSTRUMENT_PID]: completePid,
          [HAZOP_MATRIX]: withExtra,
          [SAFETY_CLOSURE]: extraTag,
        })
      )
    ).toEqual({
      found: "2 do not match",
      problem:
        "Named, but not in the index: LT-901 (HAZ-01, SIS-01), PT-902 (SIS-01).",
    })
  })
})

describe("CHK-07 No high or critical risk left", () => {
  it("passes on the sample", () => {
    expect(check("CHK-07")).toEqual({ found: "0 left, 8 of 8 closed" })
  })

  it("reports too few rows first, then incomplete, high residual risk and not closed", () => {
    expect(
      check("CHK-07", {
        [HAZOP_MATRIX]: {
          ...hazop,
          [HAZARDS]: tableOf(hazop, HAZARDS).slice(0, 7),
        },
      })
    ).toEqual({
      found: "0 left, 7 of 7 closed",
      problem: "Only 7 of 8 hazards.",
    })

    expect(
      check("CHK-07", { [HAZOP_MATRIX]: withHazardRow("HAZ-07", { node: "" }) })
    ).toEqual({
      found: "0 left, 7 of 8 closed",
      problem: "Not complete: HAZ-07.",
    })

    expect(
      check("CHK-07", { [HAZOP_MATRIX]: withHazardRow("HAZ-05", { resL: "3" }) })
    ).toEqual({
      found: "1 left, 8 of 8 closed",
      problem: "Still High or Critical: HAZ-05 (12).",
    })

    expect(
      check("CHK-07", {
        [HAZOP_MATRIX]: withHazardRow("HAZ-05", { resS: "5", resL: "3" }),
      })
    ).toEqual({
      found: "1 left, 8 of 8 closed",
      problem: "Still High or Critical: HAZ-05 (15).",
    })

    expect(
      check("CHK-07", {
        [HAZOP_MATRIX]: withHazardRow("HAZ-06", { status: IN_REVIEW }),
      })
    ).toEqual({
      found: "0 left, 7 of 8 closed",
      problem: "Not closed: HAZ-06.",
    })

    // Several reasons at once, in their order.
    const several: JsonObject = {
      ...hazop,
      [HAZARDS]: tableOf(hazop, HAZARDS)
        .slice(0, 7)
        .map((row) => ({
          ...row,
          ...(row.id === "HAZ-07" && { node: "" }),
          ...(row.id === "HAZ-05" && { resL: "3" }),
          ...(row.id === "HAZ-06" && { status: IN_REVIEW }),
        })),
    }

    expect(check("CHK-07", { [HAZOP_MATRIX]: several })).toEqual({
      found: "1 left, 5 of 7 closed",
      problem:
        "Only 7 of 8 hazards. Not complete: HAZ-07. Still High or Critical: HAZ-05 (12). Not closed: HAZ-06.",
    })

    // It names five at most.
    const sixOpen: JsonObject = {
      ...hazop,
      [HAZARDS]: tableOf(hazop, HAZARDS).map((row, index) =>
        index < 6 ? { ...row, status: IN_REVIEW } : row
      ),
    }

    expect(check("CHK-07", { [HAZOP_MATRIX]: sixOpen })).toEqual({
      found: "0 left, 2 of 8 closed",
      problem:
        "Not closed: HAZ-01, HAZ-02, HAZ-03, HAZ-04, HAZ-05 and 1 more.",
    })
  })
})

describe("CHK-08 Safety layers verified and on the P&ID, and P5.4 summary", () => {
  it("passes on the sample and reports every failure reason", () => {
    expect(check("CHK-08")).toEqual({
      found: "6 of 6 verified, 5 of 5 hazards covered",
    })

    expect(
      check(
        "CHK-08",
        sampleRecords({
          [SAFETY_CLOSURE]: {
            ...closure,
            [SIS_LAYERS]: tableOf(closure, SIS_LAYERS).slice(0, 4),
          },
        })
      )
    ).toEqual({
      found: "4 of 4 verified, 3 of 5 hazards covered",
      problem:
        "Only 4 of 5 safety layers. No verified safety layer: HAZ-03, HAZ-08.",
    })

    expect(
      check(
        "CHK-08",
        sampleRecords({
          [SAFETY_CLOSURE]: withLayerRow("SIS-03", { method: "" }),
        })
      )
    ).toEqual({
      found: "5 of 6 verified, 5 of 5 hazards covered",
      problem: "Not complete: SIS-03.",
    })

    expect(
      check(
        "CHK-08",
        sampleRecords({
          [SAFETY_CLOSURE]: withLayerRow("SIS-04", { pidSynced: "No" }),
        })
      )
    ).toEqual({
      found: "6 of 6 verified, 4 of 5 hazards covered",
      problem: "Not on the P&ID: SIS-04. No verified safety layer: HAZ-06.",
    })

    expect(
      check(
        "CHK-08",
        sampleRecords({
          [SAFETY_CLOSURE]: withLayerRow("SIS-05", { status: PENDING }),
        })
      )
    ).toEqual({
      found: "5 of 6 verified, 5 of 5 hazards covered",
      problem: "Not verified: SIS-05.",
    })

    expect(
      check(
        "CHK-08",
        sampleRecords({
          [SAFETY_CLOSURE]: withLayerRow("SIS-06", { status: PENDING }),
        })
      )
    ).toEqual({
      found: "5 of 6 verified, 3 of 5 hazards covered",
      problem:
        "Not verified: SIS-06. No verified safety layer: HAZ-03, HAZ-08.",
    })

    // Changing PT-501 on P5.2 makes SIS-05 incomplete.
    const renamedTag: JsonObject = {
      ...samplePid,
      [INSTRUMENTS]: tableOf(samplePid, INSTRUMENTS).map((row) =>
        row.tag === "PT-501" ? { ...row, tag: "PT-509" } : row
      ),
    }

    expect(
      check("CHK-08", sampleRecords({ [INSTRUMENT_PID]: renamedTag }))
    ).toEqual({
      found: "5 of 6 verified, 5 of 5 hazards covered",
      problem: "Not complete: SIS-05.",
    })
  })

  it("shows the totals of P5.3 in the summary, also for rows nobody wrote in", () => {
    const untouched: JsonObject = {
      [HAZARDS]: Array.from({ length: 8 }, (_, index) => ({
        id: `HAZ-0${index + 1}`,
        status: "Open",
      })),
    }

    const outcomeWith = (payload: JsonObject) =>
      tableOf(
        liveValues(SAFETY_CLOSURE, closure, {
          limits: startingLimits,
          records: sampleRecords({ [HAZOP_MATRIX]: payload }),
        })!,
        PHASE_SUMMARY
      )[2]?.outcome

    for (const payload of [untouched, withHazardRow("HAZ-05", { resL: "3" })]) {
      const { resHighCritical, notClosed } = liveValues(HAZOP_MATRIX, payload)!

      expect(outcomeWith(payload)).toBe(
        `High or critical left: ${String(resHighCritical)}, not closed: ${String(notClosed)}`
      )
    }

    expect(outcomeWith(untouched)).toBe(
      "High or critical left: 0, not closed: 0"
    )
  })

  it("works out P5.4 totals, uncovered hazards and phase summary live", () => {
    const live = liveValues(SAFETY_CLOSURE, closure, {
      limits: startingLimits,
      records: sampleRecords(),
    })!

    expect(live.pidSyncedCount).toBe("6 of 6")
    expect(live.verifiedCount).toBe("6 of 6")
    expect(live.uncoveredHazards).toBe("None")
    expect(live[PHASE_SUMMARY]).toEqual([
      { outcome: "Limits: 8 of 8, interlocks: 5 of 5", status: PASSED },
      {
        outcome: "12 tags, 4 do not match, 333.3% spare channels",
        status: NOT_YET,
      },
      { outcome: "High or critical left: 0, not closed: 0", status: PASSED },
      { outcome: "On the P&ID: 6 of 6, verified: 6 of 6", status: PASSED },
    ])

    const allPassing = liveValues(SAFETY_CLOSURE, closure, {
      limits: startingLimits,
      records: sampleRecords({ [INSTRUMENT_PID]: completePid }),
    })!

    expect(allPassing[PHASE_SUMMARY]).toEqual([
      { outcome: "Limits: 8 of 8, interlocks: 5 of 5", status: PASSED },
      {
        outcome: "16 tags, 0 do not match, 225.0% spare channels",
        status: PASSED,
      },
      { outcome: "High or critical left: 0, not closed: 0", status: PASSED },
      { outcome: "On the P&ID: 6 of 6, verified: 6 of 6", status: PASSED },
    ])

    const pendingSix = withLayerRow("SIS-06", { status: PENDING })

    const livePending = liveValues(SAFETY_CLOSURE, pendingSix, {
      limits: startingLimits,
      records: sampleRecords(),
    })!

    expect(livePending.uncoveredHazards).toBe("HAZ-03, HAZ-08")
    expect(livePending.verifiedCount).toBe("5 of 6")
    expect(tableOf(livePending, PHASE_SUMMARY)[3]).toEqual({
      outcome: "On the P&ID: 6 of 6, verified: 5 of 6",
      status: NOT_YET,
    })

    // Pure readers work from saved answers alone for later phases.
    expect(safetyLayersOf(closure)).toHaveLength(6)
    expect(
      uncoveredHazardsOf(hazardsOf(hazop), safetyLayersOf(pendingSix))
    ).toEqual(["HAZ-03", "HAZ-08"])
  })

  it("never allows CHK-07 or CHK-08 to be waived", () => {
    for (const id of ["CHK-07", "CHK-08"]) {
      expect(gate.checks.find((each) => each.id === id)?.mayStillFail).toBeUndefined()
    }
  })
})

describe("03E in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("exposes all four screens, eight checks and four release rows", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { registeredTools } = await import("@/lib/tools")
    const { allGates } = await import("@/workbooks/gates")

    expect(
      registeredTools
        .filter(({ workbook }) => workbook === "03E")
        .map(({ id }) => id)
    ).toEqual(["03E-P5.1", "03E-P5.2", "03E-P5.3", "03E-P5.4"])

    const pg5 = allGates["03E"]!

    expect(pg5.checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
      "CHK-06",
      "CHK-07",
      "CHK-08",
    ])
    expect(pg5.releases.map(({ id }) => id)).toEqual([
      "REL-01",
      "REL-02",
      "REL-03",
      "REL-04",
    ])
    expect(pg5.signsFor).toEqual({
      CA: "ISA-5.1 P&IDs & PLC I/O parity",
      AN: "5x5 HAZOP & IEC 61511 safeguards",
      PL: "Phase completeness & release pack",
    })
  })
})

describe("limit dialog title keeps acronyms capitalised", () => {
  it("formats Spare PLC channels and CAPEX ceiling in sentence case", () => {
    expect(headingOf("Change Spare PLC channels")).toBe(
      "Change spare PLC channels"
    )
    expect(headingOf("Change CAPEX ceiling")).toBe("Change CAPEX ceiling")
  })
})
