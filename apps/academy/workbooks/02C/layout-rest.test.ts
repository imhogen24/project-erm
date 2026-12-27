import type { JsonObject } from "@imhogen/engine/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import {
  cadDfmaProblems,
  cadDfmaValues,
  cadStatusOf,
  dfmaResultsOf,
} from "@/lib/cad-dfma"
import {
  bomTotalOf,
  definitiveSpecProblems,
  definitiveSpecValues,
  lineTotalOf,
} from "@/lib/definitive-spec"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  dryMassOf,
  prelimLayoutProblems,
  prelimLayoutValues,
  roomLeftText,
} from "@/lib/prelim-layout"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import {
  CAD_CLASH_DFMA,
  DEFINITIVE_SPEC,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  sampleCadDfma,
  sampleCadDfmaSettled,
  sampleDefinitiveSpec,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"

const limits: LimitsNow = {
  ...startingLimits,
  budget_cap: 4200,
  max_dry_mass: 65,
}

const sampleOf = (toolId: string, values: JsonObject) =>
  withGivenIds(toolId, undefined, values)

const prelim = sampleOf(PRELIM_LAYOUT, samplePrelimLayout)

const spec = sampleOf(DEFINITIVE_SPEC, sampleDefinitiveSpec)

const specSettled = sampleOf(DEFINITIVE_SPEC, sampleDefinitiveSpecSettled)

const cadDfma = sampleOf(CAD_CLASH_DFMA, sampleCadDfma)

const cadDfmaSettled = sampleOf(CAD_CLASH_DFMA, sampleCadDfmaSettled)

const runCheck = (
  id: string,
  records: Record<string, JsonObject | undefined>,
  now: LimitsNow = limits
) =>
  gateOf("02C")
    .checks.find((check) => check.id === id)!
    .run({ records, limits: now })

const withMasses = (masses: number[]): JsonObject => ({
  ...prelim,
  zones: tableOf(prelim, "zones").map((row, index) => ({
    ...row,
    mass: masses[index]!,
  })),
})

describe("Worked out #1: mass", () => {
  const base = [21.5, 14.2, 4.5, 6.8, 14.0, 3.4]

  it.each([
    [base, 65, 64.4, "0.6 kg left"],
    [[21.5, 14.2, 4.5, 6.8, 15.0, 3.4], 65, 65.4, "0.4 kg over"],
    [[21.5, 14.2, 4.5, 6.8, 14.6, 3.4], 65, 65, "0 left"],
    [base, null, 64.4, "Not set"],
  ] as const)(
    "sums %j against %s -> %s (%s)",
    (masses, maxMass, expectedTotal, expectedLeft) => {
      const payload = withMasses([...masses])
      const now = { ...limits, max_dry_mass: maxMass }

      expect(dryMassOf(payload)).toBe(expectedTotal)
      expect(prelimLayoutValues(payload, { limits: now })).toMatchObject({
        estimatedDryMass: `${expectedTotal} kg`,
        maximumDryMass: maxMass === null ? "Not set" : `${maxMass} kg`,
        massLeft: expectedLeft,
      })
    }
  )

  it("returns undefined for dryMassOf when there are no zones", () => {
    expect(dryMassOf(undefined)).toBeUndefined()
    expect(dryMassOf({ zones: [] })).toBeUndefined()
  })
})

describe("Worked out #2: machine size", () => {
  it.each([
    ["Length", 850, 820, "30"],
    ["Width", 700, 660, "40"],
    ["Height", 950, 910, "40"],
    ["Length", 850, 860, "10 mm over"],
    ["Length", 850, 850, "0"],
    ["Length", undefined, 820, "-"],
  ] as const)("%s (%s allowed, %s machine) -> %s", (_, allowed, machine, expected) => {
    expect(roomLeftText(allowed, machine)).toBe(expected)
  })
})

describe("Worked out #3: BOM", () => {
  it("computes line totals to two decimals (e.g. 2 x 140 = GHS 280.00)", () => {
    expect(lineTotalOf({ quantity: 2, unitCost: 140 })).toBe(280)

    const computed = computedCells(getTool(DEFINITIVE_SPEC)!.fields, spec)
    const rows = tableOf(computed, "parts")

    expect(rows[3]!.lineTotal).toBe("GHS 280.00")
    expect(rows[2]!.lineTotal).toBe("GHS 290.00")
  })

  it.each([
    [4200, "GHS 4,280", "GHS 80 over"],
    [4800, "GHS 4,280", "GHS 520 left"],
    [4280, "GHS 4,280", "0 left"],
    [null, "GHS 4,280", "Not set"],
  ] as const)("cap %s gives total %s and left %s", (cap, total, left) => {
    expect(bomTotalOf(spec)).toBe(4280)
    expect(
      definitiveSpecValues(spec, { limits: { ...limits, budget_cap: cap } })
    ).toMatchObject({
      partsCount: "12",
      piecesCount: "13",
      bomTotal: total,
      budgetCap: cap === null ? "Not set" : `GHS ${cap.toLocaleString("en-US")}`,
      budgetLeft: left,
    })
  })

  it("counts only rows with a Part Name in Parts specified and G-3.7 Found", () => {
    const emptyTen: JsonObject = {
      parts: Array.from({ length: 10 }, (_, index) => ({
        id: `PRT-${String(index + 1).padStart(2, "0")}`,
      })),
    }

    expect(definitiveSpecValues(emptyTen, { limits })).toMatchObject({
      partsCount: "0",
      piecesCount: "0",
      bomTotal: "GHS 0",
    })
    expect(runCheck("G-3.7", { [DEFINITIVE_SPEC]: emptyTen })).toMatchObject({
      found: "0 parts, GHS 0",
      problem: expect.stringContaining("0 of 10 parts."),
    })

    const oneNamed: JsonObject = {
      parts: tableOf(emptyTen, "parts").map((row, index) =>
        index === 0
          ? { ...row, name: "Base Frame Weldment", quantity: 1, unitCost: 520 }
          : row
      ),
    }

    expect(definitiveSpecValues(oneNamed, { limits })).toMatchObject({
      partsCount: "1",
      piecesCount: "1",
      bomTotal: "GHS 520",
    })
    expect(runCheck("G-3.7", { [DEFINITIVE_SPEC]: oneNamed })).toMatchObject({
      found: "1 part, GHS 520",
      problem: expect.stringContaining("1 of 10 parts."),
    })
  })
})

describe("Worked out #4: CAD status", () => {
  it.each([
    ["Yes", 0, "Yes", "Clean"],
    ["Yes", 0, "No", "WIP"],
    ["Yes", 1, "Yes", "WIP"],
    ["No", 0, "Yes", "WIP"],
    ["Yes", undefined, "Yes", "WIP"],
  ] as const)(
    "Tree=%s, Clashes=%s, Fits=%s -> %s",
    (treeClean, clashes, fitsLocked, expected) => {
      expect(
        cadStatusOf({
          treeClean,
          ...(clashes !== undefined && { clashes }),
          fitsLocked,
        })
      ).toBe(expected)
    }
  )

  it("computes CAD totals on the sample", () => {
    expect(
      cadDfmaValues(cadDfma, {
        limits,
        records: { [PRELIM_LAYOUT]: prelim },
      })
    ).toMatchObject({
      cadClean: "5 of 6",
      hardClashes: "0",
      fitsLocked: "5 of 6",
      bomLines: "22",
    })
  })
})

describe("Worked out #5: DFMA result", () => {
  const resultOf = (
    id: string,
    payload: JsonObject,
    options?: {
      maxMass?: number | null
      prelimRecord?: JsonObject | undefined
    }
  ) =>
    dfmaResultsOf(payload, {
      limits: {
        ...limits,
        max_dry_mass:
          options && "maxMass" in options ? options.maxMass! : 65,
      },
      records: {
        [PRELIM_LAYOUT]:
          options && "prelimRecord" in options ? options.prelimRecord : prelim,
      },
    }).find((row) => row.id === id)

  const withDfma = (id: string, patch: JsonObject): JsonObject => ({
    ...cadDfma,
    dfma: tableOf(cadDfma, "dfma").map((row) =>
      row.id === id ? { ...row, ...patch } : row
    ),
  })

  it("matches every row of the sheet's table", () => {
    expect(resultOf("DFM-01", cadDfma)).toMatchObject({
      target: 30,
      actual: 22,
      result: "Pass",
    })
    expect(resultOf("DFM-02", cadDfma)).toMatchObject({
      target: 3,
      actual: 2,
      result: "Pass",
    })
    expect(resultOf("DFM-03", withDfma("DFM-03", { target: 25 }))).toMatchObject(
      { target: 25, actual: 18, result: "Pass" }
    )
    expect(resultOf("DFM-04", cadDfma)).toMatchObject({
      target: 65,
      actual: 64.4,
      result: "Pass",
    })
    expect(resultOf("DFM-05", cadDfma)).toMatchObject({
      target: 100,
      actual: 85,
      result: "Not met",
    })
    expect(resultOf("DFM-05", withDfma("DFM-05", { actual: 100 }))).toMatchObject(
      { target: 100, actual: 100, result: "Pass" }
    )
    expect(resultOf("DFM-01", withDfma("DFM-01", { target: 20 }))).toMatchObject(
      { target: 20, actual: 22, result: "Not met" }
    )
    expect(resultOf("DFM-04", cadDfma, { maxMass: null })).toMatchObject({
      target: undefined,
      actual: 64.4,
      result: "-",
    })
    expect(
      resultOf("DFM-04", cadDfma, { prelimRecord: undefined })
    ).toMatchObject({
      target: 65,
      actual: undefined,
      result: "-",
    })
  })

  it("shows - for DFM-01 actual and result while any CAD row is missing BOM Lines", () => {
    const missingBom: JsonObject = {
      ...cadDfma,
      cad: tableOf(cadDfma, "cad").map((row) =>
        row.id === "CAD-06" ? { ...row, bomLines: null } : row
      ),
    }

    expect(resultOf("DFM-01", missingBom)).toMatchObject({
      target: 30,
      actual: undefined,
      result: "-",
    })

    const worked = cadDfmaValues(missingBom, {
      limits,
      records: { [PRELIM_LAYOUT]: prelim },
    })

    expect(worked.bomLines).toBe("20")
    expect(tableOf(worked, "dfma")[0]).toMatchObject({
      actual: "-",
      result: "-",
    })
    expect(
      runCheck("G-3.9", {
        [PRELIM_LAYOUT]: prelim,
        [CAD_CLASH_DFMA]: missingBom,
      })
    ).toEqual({
      found: "3 of 5",
      problem: "Not met: DFM-01, DFM-05.",
    })
  })
})

describe("Worked out #6: gate checks G-3.5 to G-3.9", () => {
  it("G-3.5 passes on the sample, and fails for unlocked, too few, over allowed, or oversized zone", () => {
    expect(runCheck("G-3.5", { [PRELIM_LAYOUT]: prelim })).toEqual({
      found: "6 of 6 zones, 820 x 660 x 910 mm",
    })

    const unlocked = {
      ...prelim,
      zones: tableOf(prelim, "zones").map((row) =>
        row.id === "ZON-04" ? { ...row, status: "Open" } : row
      ),
    }

    expect(runCheck("G-3.5", { [PRELIM_LAYOUT]: unlocked })).toEqual({
      found: "5 of 6 zones, 820 x 660 x 910 mm",
      problem: "Not locked: ZON-04.",
    })

    const tooLong = {
      ...prelim,
      overallSize: tableOf(prelim, "overallSize").map((row) =>
        row.dimension === "Length" ? { ...row, machine: 860 } : row
      ),
    }

    expect(runCheck("G-3.5", { [PRELIM_LAYOUT]: tooLong }).problem).toBe(
      "The length is 10 mm over."
    )

    const bigZone = {
      ...prelim,
      zones: tableOf(prelim, "zones").map((row) =>
        row.id === "ZON-02" ? { ...row, length: 900 } : row
      ),
    }

    expect(runCheck("G-3.5", { [PRELIM_LAYOUT]: bigZone }).problem).toBe(
      "Larger than the machine: ZON-02."
    )

    const tooFew = {
      ...prelim,
      zones: tableOf(prelim, "zones").slice(0, 5),
    }

    expect(runCheck("G-3.5", { [PRELIM_LAYOUT]: tooFew }).problem).toBe(
      "5 of 6 zones."
    )

    // Caps listed items at 5, then "and 3 more".
    const eightOpen = {
      ...prelim,
      zones: Array.from({ length: 8 }, (_, index) => ({
        ...tableOf(prelim, "zones")[0],
        id: `ZON-0${index + 1}`,
        status: "Open",
      })),
    }

    expect(runCheck("G-3.5", { [PRELIM_LAYOUT]: eightOpen }).problem).toBe(
      "Not locked: ZON-01, ZON-02, ZON-03, ZON-04, ZON-05 and 3 more."
    )
  })

  it("G-3.6 checks dry mass within limit, over limit, at limit, unset, and empty", () => {
    expect(runCheck("G-3.6", { [PRELIM_LAYOUT]: prelim })).toEqual({
      found: "64.4 kg",
      note: "0.6 below the limit",
    })

    expect(
      runCheck("G-3.6", {
        [PRELIM_LAYOUT]: withMasses([21.5, 14.2, 4.5, 6.8, 15.0, 3.4]),
      })
    ).toEqual({
      found: "65.4 kg",
      problem: "The zones weigh 65.4 kg, 0.4 kg over the maximum dry mass.",
    })

    expect(
      runCheck("G-3.6", {
        [PRELIM_LAYOUT]: withMasses([21.5, 14.2, 4.5, 6.8, 14.6, 3.4]),
      })
    ).toEqual({ found: "65 kg" })

    expect(
      runCheck(
        "G-3.6",
        { [PRELIM_LAYOUT]: prelim },
        { ...limits, max_dry_mass: null }
      ).problem
    ).toBe("The maximum dry mass is not set. Ask your supervisor to set it.")

    expect(runCheck("G-3.6", {}).problem).toBe("No zones are filled in yet.")
  })

  it("G-3.7 fails on the sample (GHS 80 over), passes at cap or 4,800, and reports incomplete/too few/unset", () => {
    expect(runCheck("G-3.7", { [DEFINITIVE_SPEC]: spec })).toEqual({
      found: "12 parts, GHS 4,280",
      problem: "The parts cost GHS 4,280, GHS 80 over the budget cap.",
    })

    expect(runCheck("G-3.7", { [DEFINITIVE_SPEC]: specSettled })).toEqual({
      found: "12 parts, GHS 4,200",
    })

    expect(
      runCheck(
        "G-3.7",
        { [DEFINITIVE_SPEC]: spec },
        { ...limits, budget_cap: 4800 }
      )
    ).toEqual({
      found: "12 parts, GHS 4,280",
      note: "520 below the cap",
    })

    const incomplete = {
      ...specSettled,
      parts: tableOf(specSettled, "parts").map((row) =>
        row.id === "PRT-08" ? { ...row, otherBasis: "" } : row
      ),
    }

    expect(runCheck("G-3.7", { [DEFINITIVE_SPEC]: incomplete }).problem).toBe(
      "Not complete: PRT-08."
    )

    const tooFew = {
      ...specSettled,
      parts: tableOf(specSettled, "parts").slice(0, 9),
    }

    expect(runCheck("G-3.7", { [DEFINITIVE_SPEC]: tooFew }).problem).toBe(
      "9 of 10 parts."
    )

    expect(
      runCheck(
        "G-3.7",
        { [DEFINITIVE_SPEC]: spec },
        { ...limits, budget_cap: null }
      ).problem
    ).toBe("The budget cap is not set. Ask your supervisor to set it.")
  })

  it("G-3.8 fails on the sample (CAD-06), passes when settled, and reports too few", () => {
    expect(runCheck("G-3.8", { [CAD_CLASH_DFMA]: cadDfma })).toEqual({
      found: "5 of 6 clean, 0 clashes",
      problem: "Not clean: CAD-06.",
    })

    expect(runCheck("G-3.8", { [CAD_CLASH_DFMA]: cadDfmaSettled })).toEqual({
      found: "6 of 6 clean, 0 clashes",
    })

    const tooFew = {
      ...cadDfmaSettled,
      cad: tableOf(cadDfmaSettled, "cad").slice(0, 5),
    }

    expect(runCheck("G-3.8", { [CAD_CLASH_DFMA]: tooFew }).problem).toBe(
      "5 of 6 sub-assemblies."
    )
  })

  it("G-3.9 fails on the sample (DFM-05), passes when settled, and reports unset mass limit", () => {
    expect(
      runCheck("G-3.9", {
        [PRELIM_LAYOUT]: prelim,
        [CAD_CLASH_DFMA]: cadDfma,
      })
    ).toEqual({
      found: "4 of 5",
      problem: "Not met: DFM-05.",
    })

    expect(
      runCheck("G-3.9", {
        [PRELIM_LAYOUT]: prelim,
        [CAD_CLASH_DFMA]: cadDfmaSettled,
      })
    ).toEqual({ found: "5 of 5" })

    expect(
      runCheck(
        "G-3.9",
        { [PRELIM_LAYOUT]: prelim, [CAD_CLASH_DFMA]: cadDfmaSettled },
        { ...limits, max_dry_mass: null }
      )
    ).toEqual({
      found: "4 of 5",
      problem: "The maximum dry mass is not set. Ask your supervisor to set it.",
    })
  })
})

describe("Wrong answers and validation messages", () => {
  it("reports a zone larger than the machine in length, width, or height", () => {
    const oversized = {
      ...prelim,
      zones: tableOf(prelim, "zones").map((row, index) =>
        index === 0 ? { ...row, length: 830, width: 670, height: 920 } : row
      ),
    }

    expect(prelimLayoutProblems(oversized)).toEqual([
      {
        field: "zones",
        row: 0,
        column: "length",
        message: "This is more than the machine's length.",
      },
      {
        field: "zones",
        row: 0,
        column: "width",
        message: "This is more than the machine's width.",
      },
      {
        field: "zones",
        row: 0,
        column: "height",
        message: "This is more than the machine's height.",
      },
    ])
  })

  it("does not treat being over a limit as a wrong answer", () => {
    const overAllowed = {
      ...prelim,
      overallSize: tableOf(prelim, "overallSize").map((row) =>
        row.dimension === "Length" ? { ...row, machine: 860 } : row
      ),
    }

    expect(prelimLayoutProblems(overAllowed)).toEqual([])
    expect(prelimLayoutProblems(withMasses([21.5, 14.2, 4.5, 6.8, 15, 3.4]))).toEqual([])
    expect(definitiveSpecProblems(spec)).toEqual([])
  })

  it("reports a part without a calculation or other basis, non-whole Qty, and duplicate CAD file names", () => {
    const broken = {
      ...spec,
      parts: tableOf(spec, "parts").map((row, index) =>
        index === 7
          ? { ...row, models: "", otherBasis: "", quantity: 1.5 }
          : index === 1
            ? { ...row, cadFileName: "IGA-CP-FRM-001.iam" }
            : row
      ),
    }

    expect(definitiveSpecProblems(broken)).toEqual([
      {
        field: "parts",
        row: 7,
        column: "otherBasis",
        message: "Pick a calculation or say what it is based on.",
      },
      {
        field: "parts",
        row: 7,
        column: "quantity",
        message: "Enter a whole number.",
      },
    ])

    const live = typedProblems(DEFINITIVE_SPEC, broken, getTool(DEFINITIVE_SPEC)!, {
      limits,
      records: {},
    })

    expect(live).toContainEqual({
      field: "parts",
      row: 0,
      column: "cadFileName",
      message: "Part PRT-01: the same CAD File Name as Part PRT-02",
    })
    expect(live).toContainEqual({
      field: "parts",
      row: 1,
      column: "cadFileName",
      message: "Part PRT-02: the same CAD File Name as Part PRT-01",
    })
  })

  it("reports negative clashes, non-whole numbers, and out-of-range percentage", () => {
    const broken = {
      ...cadDfma,
      cad: tableOf(cadDfma, "cad").map((row, index) =>
        index === 0 ? { ...row, clashes: -1, bomLines: 2.5 } : row
      ),
      dfma: tableOf(cadDfma, "dfma").map((row) =>
        row.id === "DFM-01"
          ? { ...row, target: 30.5 }
          : row.id === "DFM-05"
            ? { ...row, actual: 105 }
            : row
      ),
    }

    expect(cadDfmaProblems(broken)).toEqual([
      { field: "cad", row: 0, column: "clashes", message: "Enter 0 or more." },
      {
        field: "cad",
        row: 0,
        column: "bomLines",
        message: "Enter a whole number.",
      },
      {
        field: "dfma",
        row: 0,
        column: "target",
        message: "Enter a whole number.",
      },
      {
        field: "dfma",
        row: 4,
        column: "actual",
        message: "Enter a number from 0 to 100.",
      },
    ])
  })

  it("reports too few rows for zones, parts, and CAD", () => {
    const short = (toolId: string, payload: JsonObject, table: string) =>
      typedProblems(
        toolId,
        { ...payload, [table]: tableOf(payload, table).slice(0, 1) },
        getTool(toolId)!,
        { limits, records: {} }
      ).map(({ message }) => message)

    expect(short(PRELIM_LAYOUT, prelim, "zones")).toContain("Add at least 6 rows.")
    expect(short(DEFINITIVE_SPEC, spec, "parts")).toContain(
      "Add at least 10 rows."
    )
    expect(short(CAD_CLASH_DFMA, cadDfma, "cad")).toContain("Add at least 6 rows.")
  })

  it("refuses saving values into systemWhen cells on DFMA", () => {
    const spoofed = {
      ...cadDfma,
      dfma: tableOf(cadDfma, "dfma").map((row) =>
        row.id === "DFM-01" ? { ...row, actual: 1 } : row
      ),
    }

    const result = validateRecord(CAD_CLASH_DFMA, spoofed, { forSubmit: false })

    expect(result.ok).toBe(false)
  })
})
