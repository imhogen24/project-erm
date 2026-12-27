import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  withGivenIds,
  withoutLastNumbers,
} from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { brokenIdPicks, getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import {
  componentBalance,
  errorText,
  flowText,
  massBalanceProblems,
  massBalanceValues,
  moistureText,
  plantBalance,
  streamMetrics,
  streamsOf,
  unitBalances,
} from "@/lib/mass-balance"
import { limitFieldsOf, startingLimits } from "@/lib/project-limits"
import { DESIGN_BASIS, MASS_BALANCE } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"
import { sampleMassBalance } from "@/scripts/db/seed-mass-balance"
import { usesReadOnlyLayout } from "@imhogen/ui/lib/column-widths"
import {
  massBalanceClosed,
  streamsMatchBasis,
  unfinishedGate,
} from "@/workbooks/03C/gate"
import {
  plantClosureTable,
  unitClosuresTable,
} from "@/workbooks/03C/mass-balance-tables"

const rowsOf = z.array(z.record(z.string(), z.json()))

const p31 = withGivenIds(DESIGN_BASIS, undefined, {
  ...sampleDesignBasis,
  flowDiagram: {
    scene: "file:00000000-0000-4000-8000-000000000001",
    image: "file:00000000-0000-4000-8000-000000000001",
  },
})

const p32 = withGivenIds(MASS_BALANCE, undefined, sampleMassBalance)

const withStreams = (
  payload: JsonObject,
  change: (rows: JsonObject[]) => JsonObject[]
): JsonObject => ({
  ...payload,
  streams: change(rowsOf.parse(payload.streams)),
})

const withStream = (id: string, change: JsonObject) =>
  withStreams(p32, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const withBasis = (id: string, value: number | null) => ({
  ...p31,
  designBasis: rowsOf
    .parse(p31.designBasis)
    .map((row) => (row.id === id ? { ...row, value } : row)),
})

const around = (
  records: Record<string, JsonObject | undefined> = { [DESIGN_BASIS]: p31 },
  limit = 0.5
) => ({
  records,
  limits: { ...startingLimits, balance_closure_limit: limit },
})

describe("stream metrics (Worked out by the app #1)", () => {
  it.each([
    [320, 680, "1,000", "68.0%", "212.5%"],
    [260, 35.4, "295.4", "12.0%", "13.6%"],
    [0, 1500, "1,500", "100.0%", "-"],
  ])(
    "solids %d + water %d -> total %s, WB %s, DB %s",
    (solids, water, total, wb, db) => {
      const m = streamMetrics(solids, water)

      expect(flowText(m.total)).toBe(total)
      expect(moistureText(m.moistureWb)).toBe(wb)
      expect(moistureText(m.moistureDb)).toBe(db)
    }
  )

  it("keeps 6-decimal precision on 12.0% WB (0.119838)", () => {
    expect(streamMetrics(260, 35.4).moistureWb).toBe(11.983751)
  })
})

describe("closure rules (Worked out by the app #4)", () => {
  it("closes all five units and the plant on the sample", () => {
    const values = massBalanceValues(p32, around())

    expect(values.plantClosure).toEqual([
      {
        material: "Dry solids",
        plantIn: "320",
        plantOut: "320",
        error: "0.000%",
        limit: "0.5%",
        result: "Closed",
      },
      {
        material: "Water",
        plantIn: "2,180",
        plantOut: "2,180",
        error: "0.000%",
        limit: "0.5%",
        result: "Closed",
      },
      {
        material: "Total mass",
        plantIn: "2,500",
        plantOut: "2,500",
        error: "0.000%",
        limit: "0.5%",
        result: "Closed",
      },
    ])
    expect(values.unitsClosed).toBe("5 of 5")
    expect(values.largestUnitError).toBe("0.000%")
    expect(values.largestPlantError).toBe("0.000%")
  })

  it("catches S-07 water = 45 on UOP-05 while the plant stays closed", () => {
    const edited = withStream("S-07", { water: 45 })
    const streams = streamsOf(edited, p31)
    const plant = plantBalance(streams, 0.5)
    const units = unitBalances(streams, p31, 0.5)
    const uop5 = units.find((u) => u.unitId === "UOP-05")!

    expect(errorText(uop5.water.error)).toBe("4.068%")
    expect(errorText(uop5.total.error)).toBe("1.935%")
    expect(uop5.gate).toBe("Unbalanced")

    expect(errorText(plant.water.error)).toBe("0.440%")
    expect(errorText(plant.total.error)).toBe("0.384%")
    expect(plant.isClosed).toBe(true)

    // With limit raised to 5%, UOP-05 closes again.
    expect(
      unitBalances(streams, p31, 5).find((u) => u.unitId === "UOP-05")!.gate
    ).toBe("Closed")
  })

  it("catches S-10 = 250 solids and 246 water on UOP-04 and UOP-05 even though totals close", () => {
    const edited = withStream("S-10", { drySolids: 250, water: 246 })
    const streams = streamsOf(edited, p31)
    const units = unitBalances(streams, p31, 0.5)
    const uop4 = units.find((u) => u.unitId === "UOP-04")!
    const uop5 = units.find((u) => u.unitId === "UOP-05")!

    expect(errorText(uop4.total.error)).toBe("0.000%")
    expect(errorText(uop4.drySolids.error)).toBe("3.788%")
    expect(errorText(uop4.water.error)).toBe("1.706%")
    expect(uop4.gate).toBe("Unbalanced")

    expect(errorText(uop5.total.error)).toBe("0.000%")
    expect(errorText(uop5.drySolids.error)).toBe("4.000%")
    expect(errorText(uop5.water.error)).toBe("4.065%")
    expect(uop5.gate).toBe("Unbalanced")
  })

  it("shows UOP-02 Unbalanced and UOP-03 No stream in when S-11 is removed", () => {
    const withoutS11 = withStreams(p32, (rows) =>
      rows.filter((row) => row.id !== "S-11")
    )

    const units = unitBalances(streamsOf(withoutS11, p31), p31, 0.5)

    expect(units.find((u) => u.unitId === "UOP-02")!.gate).toBe("Unbalanced")
    expect(units.find((u) => u.unitId === "UOP-03")!.gate).toBe("No stream in")
  })

  it("shows UOP-05 No stream out when S-06 and S-07 are removed", () => {
    const withoutOutputs = withStreams(p32, (rows) =>
      rows.filter((row) => row.id !== "S-06" && row.id !== "S-07")
    )

    const units = unitBalances(streamsOf(withoutOutputs, p31), p31, 0.5)

    expect(units.find((u) => u.unitId === "UOP-05")!.gate).toBe("No stream out")
  })

  it("opts plantClosure and unitClosures into compact read-only layout", () => {
    expect(usesReadOnlyLayout(plantClosureTable)).toBe(true)
    expect(usesReadOnlyLayout(unitClosuresTable)).toBe(true)
  })

  it("checks the boundary at 0.500% vs 0.510% and zero-input cases", () => {
    expect(componentBalance(1000, 995, 0.5)).toMatchObject({
      error: 0.5,
      isClosed: true,
    })
    expect(errorText(componentBalance(1000, 995, 0.5).error)).toBe("0.500%")

    expect(componentBalance(1000, 994.9, 0.5)).toMatchObject({
      error: 0.51,
      isClosed: false,
    })
    expect(errorText(componentBalance(1000, 994.9, 0.5).error)).toBe("0.510%")

    expect(componentBalance(0, 0, 0.5)).toMatchObject({
      error: 0,
      isClosed: true,
    })
    expect(componentBalance(0, 10, 0.5)).toMatchObject({
      error: null,
      isClosed: false,
    })
    expect(errorText(componentBalance(0, 10, 0.5).error)).toBe("-")
  })

  it("shows '-' for every plant result when no stream enters or leaves the plant", () => {
    const values = massBalanceValues({ streams: [] }, around())
    const rows = rowsOf.parse(values.plantClosure)

    expect(rows.map((r) => r.result)).toEqual(["-", "-", "-"])
    expect(values.largestPlantError).toBe("-")
  })

  it("follows P3.1 unit order and leaves out unfinished streams", () => {
    const movedP31: JsonObject = {
      ...p31,
      unitOperations: [
        rowsOf.parse(p31.unitOperations)[1]!,
        rowsOf.parse(p31.unitOperations)[0]!,
        ...rowsOf.parse(p31.unitOperations).slice(2),
      ],
    }

    const values = massBalanceValues(p32, around({ [DESIGN_BASIS]: movedP31 }))

    expect(rowsOf.parse(values.unitClosures).map((r) => r.unitId)).toEqual([
      "UOP-02",
      "UOP-01",
      "UOP-03",
      "UOP-04",
      "UOP-05",
    ])

    // Removing S-11's name makes S-11 unfinished, so it is left out of UOP-03.
    const unfinished = withStream("S-11", { name: "" })
    const units = unitBalances(streamsOf(unfinished, p31), p31, 0.5)

    expect(units.find((u) => u.unitId === "UOP-03")!.gate).toBe("No stream in")
  })
})

describe("validation rules and messages", () => {
  it("reports every rule message and never stops a draft save for an open balance", () => {
    expect(
      massBalanceProblems(withStream("S-01", { drySolids: -1 }))
    ).toContainEqual({
      field: "streams",
      row: 0,
      column: "drySolids",
      message: "Enter 0 or more.",
    })

    expect(
      massBalanceProblems(withStream("S-01", { water: -0.1 }))
    ).toContainEqual({
      field: "streams",
      row: 0,
      column: "water",
      message: "Enter 0 or more.",
    })

    expect(
      massBalanceProblems(withStream("S-01", { drySolids: 0, water: 0 }))
    ).toContainEqual({
      field: "streams",
      row: 0,
      column: "drySolids",
      message: "Enter a flow above 0.",
    })

    expect(
      massBalanceProblems(
        withStream("S-08", { fromUnit: "UOP-01", toUnit: "UOP-01" })
      )
    ).toContainEqual({
      field: "streams",
      row: 7,
      column: "toUnit",
      message: "A stream cannot leave and enter the same unit.",
    })

    expect(
      massBalanceProblems(withStream("S-08", { role: "Raw material" }))
    ).toContainEqual({
      field: "streams",
      row: 7,
      column: "role",
      message: "Raw material enters the plant. Pick Plant IN or another role.",
    })

    expect(
      massBalanceProblems(withStream("S-08", { role: "Product" }))
    ).toContainEqual({
      field: "streams",
      row: 7,
      column: "role",
      message: "This leaves the plant. Pick Plant OUT or another role.",
    })

    expect(
      massBalanceProblems(withStream("S-01", { role: "Evaporated water" }))
    ).toContainEqual({
      field: "streams",
      row: 0,
      column: "role",
      message: "This leaves the plant. Pick Plant OUT or another role.",
    })

    const nine = withStreams(p32, (rows) => rows.slice(0, 9))
    const short = { field: "streams", message: "Add at least 10 rows." }

    expect(
      typedProblems(MASS_BALANCE, nine, getTool(MASS_BALANCE)!, around())
    ).toContainEqual(short)

    // An open balance still passes record validation (draft save and schema).
    const unbalanced = withoutLastNumbers(
      MASS_BALANCE,
      withStream("S-07", { water: 45 })
    )

    expect(
      validateRecord(MASS_BALANCE, unbalanced, { forSubmit: false }).ok
    ).toBe(true)
    expect(
      validateRecord(MASS_BALANCE, unbalanced, { forSubmit: true }).ok
    ).toBe(true)
  })

  it("refuses closure limits outside 0.1 to 5 with the exact message", () => {
    for (const bad of ["0.05", "6", "0", "-1"]) {
      expect(
        limitFieldsOf("balance_closure_limit").safeParse({
          value: bad,
          reason: "Test",
        }).error?.issues[0]?.message
      ).toBe("Enter a number from 0.1 to 5.")
    }

    for (const good of ["0.1", "0.5", "5"]) {
      expect(
        limitFieldsOf("balance_closure_limit").safeParse({
          value: good,
          reason: "Test",
        }).success
      ).toBe(true)
    }
  })

  it("has no broken storesId picks across registered tools", () => {
    expect(brokenIdPicks(registeredTools)).toEqual([])
  })
})

describe("CHK-03 and CHK-04 on PG-3", () => {
  const run = (
    check: typeof massBalanceClosed,
    records: Record<string, JsonObject | undefined>,
    limit = 0.5
  ) =>
    check.run({
      records,
      limits: { ...startingLimits, balance_closure_limit: limit },
    })

  it("both pass on the sample", () => {
    expect(run(massBalanceClosed, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: p32 }))
      .toEqual({ found: "5 of 5 units closed, largest error 0.000%" })

    expect(run(streamsMatchBasis, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: p32 }))
      .toEqual({ found: "1,000 kg/hr in, product at 12.0% moisture" })
  })

  it("CHK-03 reports incomplete streams, unbalanced plant, unbalanced units, missing streams, and too few rows", () => {
    const s07 = withStream("S-07", { water: 45 })

    expect(
      run(massBalanceClosed, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: s07 })
    ).toEqual({
      found: "4 of 5 units closed, largest error 4.068%",
      problem: "UOP-05 does not balance: water is 4.068% off.",
    })

    const plantBad = withStream("S-03", { water: 1510 })

    const plantResult = run(massBalanceClosed, {
      [DESIGN_BASIS]: p31,
      [MASS_BALANCE]: plantBad,
    })

    expect(plantResult.problem).toContain("The plant does not balance: water is")
    expect(plantResult.problem).toContain("UOP-01 does not balance:")

    const incomplete = withStream("S-04", { temperature: null })

    expect(
      run(massBalanceClosed, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: incomplete })
        .problem
    ).toContain("Not complete: S-04.")

    const noS11 = withStreams(p32, (rows) =>
      rows.filter((row) => row.id !== "S-11")
    )

    expect(
      run(massBalanceClosed, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: noS11 })
        .problem
    ).toContain("UOP-03 has no stream in.")

    const nine = withStreams(p32, (rows) => rows.slice(0, 9))

    expect(
      run(massBalanceClosed, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: nine })
        .problem
    ).toContain("Only 9 of 10 streams.")

    // Caps at 5 incomplete streams and says "and 3 more".
    const eightIncomplete = withStreams(p32, (rows) =>
      rows.map((row, index) => (index < 8 ? { ...row, name: "" } : row))
    )

    expect(
      run(massBalanceClosed, {
        [DESIGN_BASIS]: p31,
        [MASS_BALANCE]: eightIncomplete,
      }).problem
    ).toContain("Not complete: S-01, S-02, S-03, S-04, S-05 and 3 more.")

    // Removing S-06 and S-07 gives UOP-05 no stream out.
    const noOutputs = withStreams(p32, (rows) =>
      rows.filter((row) => row.id !== "S-06" && row.id !== "S-07")
    )

    expect(
      run(massBalanceClosed, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: noOutputs })
        .problem
    ).toContain("UOP-05 has no stream out.")

    // Empty streams table reports no plant streams and 0 of 10 streams.
    const emptyResult = run(massBalanceClosed, {
      [DESIGN_BASIS]: p31,
      [MASS_BALANCE]: { streams: [] },
    })

    expect(emptyResult.problem).toContain(
      "No stream enters or leaves the plant."
    )
    expect(emptyResult.problem).toContain("Only 0 of 10 streams.")

    // Caps more than five unclosed units with ", and N more.".
    const eightUnitsP31: JsonObject = {
      ...p31,
      unitOperations: Array.from({ length: 8 }, (_, index) => ({
        id: `UOP-0${index + 1}`,
        name: `Unit ${index + 1}`,
      })),
    }

    const manyUnitsResult = run(massBalanceClosed, {
      [DESIGN_BASIS]: eightUnitsP31,
      [MASS_BALANCE]: { streams: [] },
    })

    expect(manyUnitsResult.problem).toContain(
      "UOP-01 has no stream in. UOP-02 has no stream in. UOP-03 has no stream in. UOP-04 has no stream in. UOP-05 has no stream in, and 3 more."
    )
  })

  it("CHK-04 catches dry-basis mistake, wrong raw moisture, product moisture > target (including 12.014%), unfinished role streams, missing roles, and incomplete basis", () => {
    // 320 solids with 217.6 water (68% dry basis) fails rule 2.
    const dryBasisMistake = withStream("S-01", { drySolids: 320, water: 217.6 })

    expect(
      run(streamsMatchBasis, {
        [DESIGN_BASIS]: p31,
        [MASS_BALANCE]: dryBasisMistake,
      }).problem
    ).toBe("The raw material streams carry 537.6 kg/hr. The design basis says 1,000.")

    // Raw moisture on P3.1 changed to 70 -> dry solids in = 300, fails rule 3.
    expect(
      run(streamsMatchBasis, {
        [DESIGN_BASIS]: withBasis("PDB-02", 70),
        [MASS_BALANCE]: p32,
      }).problem
    ).toBe(
      "The raw material streams hold 320 kg/hr of dry solids. The design basis gives 300. Check wet and dry basis."
    )

    // S-07 water = 45 -> 45 / 305 = 14.8% > 12%, fails rule 4.
    expect(
      run(streamsMatchBasis, {
        [DESIGN_BASIS]: p31,
        [MASS_BALANCE]: withStream("S-07", { water: 45 }),
      }).problem
    ).toBe("The product has 14.8% moisture, above the target of 12%.")

    // S-07 water = 35.5 -> 35.5 / 295.5 = 12.013536% > 12%, shows 3 decimals instead of 12.0%.
    expect(
      run(streamsMatchBasis, {
        [DESIGN_BASIS]: p31,
        [MASS_BALANCE]: withStream("S-07", { water: 35.5 }),
      }).problem
    ).toBe("The product has 12.014% moisture, above the target of 12%.")

    // Unfinished Raw material stream (S-01 missing temperature) is named as incomplete, not missing role.
    const rawUnfinished = run(streamsMatchBasis, {
      [DESIGN_BASIS]: p31,
      [MASS_BALANCE]: withStream("S-01", { temperature: null }),
    })

    expect(rawUnfinished.found).toBe(
      "no complete raw material stream, product at 12.0% moisture"
    )
    expect(rawUnfinished.problem).toBe("Not complete: S-01.")
    expect(rawUnfinished.problem).not.toContain(
      "No stream has the role Raw material."
    )

    // Product stream referencing a removed unit is named as incomplete, not missing role.
    const withoutUop5: JsonObject = {
      ...p31,
      unitOperations: rowsOf
        .parse(p31.unitOperations)
        .filter((unit) => unit.id !== "UOP-05"),
    }

    const productUnfinished = run(streamsMatchBasis, {
      [DESIGN_BASIS]: withoutUop5,
      [MASS_BALANCE]: p32,
    })

    expect(productUnfinished.found).toBe(
      "1,000 kg/hr in, no complete product stream"
    )
    expect(productUnfinished.problem).toBe("Not complete: S-07.")
    expect(productUnfinished.problem).not.toContain(
      "No stream has the role Product."
    )

    // Missing Raw material and Product roles when no stream holds them.
    const noRoles = withStreams(p32, (rows) =>
      rows.map((row) => ({ ...row, role: "Other" }))
    )

    expect(
      run(streamsMatchBasis, { [DESIGN_BASIS]: p31, [MASS_BALANCE]: noRoles })
        .problem
    ).toBe(
      "No stream has the role Raw material. No stream has the role Product."
    )

    // Incomplete design basis.
    expect(
      run(streamsMatchBasis, {
        [DESIGN_BASIS]: withBasis("PDB-01", null),
        [MASS_BALANCE]: p32,
      }).problem
    ).toContain("The design basis is not complete.")
  })

  it("includes REL-02 on unfinishedGate", () => {
    expect(unfinishedGate.releases).toContainEqual({
      id: "REL-02",
      deliverable: "P3.2 Stream-by-Stream Mass Balance",
      owner: "DE",
    })
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("hides 03C-P3.2 and CHK-03/CHK-04/REL-02 in production", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { registeredTools: inProd } = await import("@/lib/tools")
    const { gateOf } = await import("@/lib/gates")

    expect(inProd.some(({ id }) => id === MASS_BALANCE)).toBe(false)
    expect(gateOf("03C").checks).toEqual([])
    expect(gateOf("03C").releases).toEqual([])
  })
})
