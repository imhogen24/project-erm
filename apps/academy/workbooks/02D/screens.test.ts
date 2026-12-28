import type { JsonObject } from "@imhogen/engine/db/schema"
import { withoutRow } from "@imhogen/engine/fields/row-options"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { brokenIdPicks } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"

import { tableOf, type GateWork } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues, problemsIn, screensRead } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitOf,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import { caseResultsOf, hotspotsOf } from "@/lib/simulation"
import { FEA_RESULTS, MESH_PARITY, VV_CHARTER } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"

import { CLOSED, NO } from "./lists"
import { vvCharter } from "./vv-charter"

const charter = withGivenIds(VV_CHARTER, undefined, sampleCharter)

const results = withGivenIds(FEA_RESULTS, undefined, sampleResults)

type Cells = Record<string, string | number | null>

// The answers with some cells of one row changed, the row found by its ID.
const changed = (
  payload: JsonObject,
  table: string,
  id: string,
  cells: Cells
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const without = (payload: JsonObject, table: string, ids: string[]) => ({
  ...payload,
  [table]: tableOf(payload, table).filter(({ id }) => !ids.includes(String(id))),
})

type Given = {
  charter?: JsonObject
  results?: JsonObject
  limits?: Partial<LimitsNow>
}

const workOf = (given: Given = {}): GateWork => ({
  records: {
    [VV_CHARTER]: given.charter ?? charter,
    [FEA_RESULTS]: given.results ?? results,
  },
  limits: { ...startingLimits, ...given.limits },
})

const run = (id: string, given?: Given) =>
  gateOf("02D")
    .checks.find((check) => check.id === id)!
    .run(workOf(given))

const material = (id: string, cells: Cells) =>
  changed(charter, "materials", id, cells)

const loadCase = (id: string, cells: Cells) =>
  changed(charter, "cases", id, cells)

const result = (id: string, cells: Cells) =>
  changed(results, "results", id, cells)

const hotspot = (id: string, cells: Cells, from = results) =>
  changed(from, "hotspots", id, cells)

// What a screen works out, for one row of a table.
const shownIn = (
  toolId: string,
  table: string,
  id: string,
  given: Given = {}
) => {
  const work = workOf(given)
  const values = work.records[toolId]!
  const index = tableOf(values, table).findIndex((row) => row.id === id)

  return tableOf(liveValues(toolId, values, work), table)[index]
}

const totals = (toolId: string, given: Given = {}) => {
  const work = workOf(given)

  return liveValues(toolId, work.records[toolId]!, work)
}

const wrong = (toolId: string, given: Given = {}) => {
  const work = workOf(given)
  const values = work.records[toolId]!

  return problemsIn(toolId, values, work).map(
    ({ field, row, column, message }) => [
      tableOf(values, field)[row!]!.id,
      column,
      message,
    ]
  )
}

const deep = (id: string, given?: Given) =>
  caseResultsOf(workOf(given)).find((each) => each.id === id)!

describe("allowable stress", () => {
  it.each([
    ["VVM-01", {}, "145"],
    ["VVM-02", {}, "107.5"],
    ["VVM-06", {}, "22.5"],
    ["VVM-01", { yield: 300 }, "150"],
    ["VVM-01", { targetFactor: 3 }, "96.667"],
    ["VVM-01", { yield: null }, "-"],
    ["VVM-01", { targetFactor: null }, "-"],
    ["VVM-01", { targetFactor: 0 }, "-"],
  ])("of %s with %o is %s", (id, cells, allowable) => {
    expect(
      shownIn(VV_CHARTER, "materials", id, { charter: material(id, cells) })
    ).toEqual({ allowable })
  })

  it("has its totals under the tables", () => {
    expect(totals(VV_CHARTER)).toMatchObject({
      materialsLocked: "6 of 6",
      lowestYield: "45 MPa",
      lowestTarget: "2",
      casesDeFeatured: "6 of 6",
      casesLocked: "6 of 6",
    })
  })

  it("counts an unfinished row in the second number only", () => {
    expect(
      totals(VV_CHARTER, {
        charter: changed(
          changed(material("VVM-01", { name: "" }), "cases", "SIM-01", {
            applied: "",
          }),
          "cases",
          "SIM-02",
          { bcsLocked: NO }
        ),
      })
    ).toMatchObject({
      materialsLocked: "5 of 6",
      casesDeFeatured: "5 of 6",
      casesLocked: "4 of 6",
    })
    expect(liveValues(VV_CHARTER, {}, workOf())).toMatchObject({
      materialsLocked: "0 of 0",
      lowestYield: "-",
      lowestTarget: "-",
    })
  })
})

describe("the results", () => {
  it.each([
    ["SIM-01", {}, "290", "6.43", "0.5", "Pass"],
    ["SIM-02", {}, "215", "3.988", "0.5", "Pass"],
    ["SIM-03", {}, "215", "7.818", "1", "Pass"],
    ["SIM-04", {}, "235", "11.691", "1", "Pass"],
    ["SIM-05", {}, "215", "2.897", "1", "Pass"],
    ["SIM-06", {}, "235", "6.119", "0.5", "Pass"],
    ["SIM-05", { mode: 24.2 }, "215", "2.897", "1", "Fail"],
    ["SIM-03", { mode: 24.2 }, "215", "7.818", "1", "Pass"],
    ["SIM-01", { stress: 145.1 }, "290", "1.998", "0.5", "Fail"],
    ["SIM-01", { deflection: 0.51 }, "290", "6.43", "0.5", "Fail"],
    // At the limit it passes.
    ["SIM-01", { stress: 145 }, "290", "2", "0.5", "Pass"],
    ["SIM-01", { deflection: 0.5 }, "290", "6.43", "0.5", "Pass"],
    ["SIM-05", { mode: 30 }, "215", "2.897", "1", "Pass"],
    ["SIM-05", { mode: 29.999 }, "215", "2.897", "1", "Fail"],
    // Cut and never rounded up.
    ["SIM-01", { stress: 145.029 }, "290", "1.999", "0.5", "Fail"],
    // Missing, or no number it can be.
    ["SIM-01", { stress: null }, "290", "-", "0.5", "-"],
    ["SIM-01", { stress: 0 }, "290", "-", "0.5", "-"],
    ["SIM-01", { deflection: null }, "290", "6.43", "0.5", "-"],
    ["SIM-01", { deflection: 0 }, "290", "6.43", "0.5", "Pass"],
    ["SIM-02", { mode: null }, "215", "3.988", "0.5", "-"],
    ["SIM-03", { mode: null }, "215", "7.818", "1", "Pass"],
  ])(
    "of %s with %o read %s, %s, %s and %s",
    (id, cells, strength, factor, allowed, word) => {
      expect(
        shownIn(FEA_RESULTS, "results", id, { results: result(id, cells) })
      ).toMatchObject({ yield: strength, factor, allowed, result: word })
    }
  )

  it("fail below the material's own target, though above the project's minimum", () => {
    const given = { charter: material("VVM-01", { targetFactor: 7 }) }

    expect(shownIn(FEA_RESULTS, "results", "SIM-01", given)).toMatchObject({
      factor: "6.43",
      result: "Fail",
    })
    expect(run("G-4.5", given).problem).toBe(
      "SIM-01 has a safety factor of 6.43, below 7.0."
    )
  })

  it("fail below the project's minimum, though above the material's target", () => {
    expect(deep("SIM-05", { limits: { min_safety_factor: 3 } }).passed).toBe(
      false
    )
  })

  it("wait for a material and a method", () => {
    const missing: Cells[] = [{ material: "VVM-09" }, { methods: "" }]

    for (const cells of missing) {
      expect(
        deep("SIM-01", { charter: loadCase("SIM-01", cells) }).passed
      ).toBeUndefined()
    }
  })

  it("compare without what dividing leaves behind", () => {
    // 6.3 over 2.1 is 2.9999999999999996.
    expect(
      deep("SIM-01", {
        charter: material("VVM-01", { yield: 6.3, targetFactor: 3 }),
        results: result("SIM-01", { stress: 2.1 }),
      })
    ).toMatchObject({ factor: 3, passed: true })
  })

  it("have their totals and follow the cases by ID, in any order", () => {
    const turned = {
      ...results,
      results: tableOf(results, "results").toReversed(),
    }

    for (const given of [{}, { results: turned }]) {
      expect(totals(FEA_RESULTS, given)).toMatchObject({
        casesPassed: "6 of 6",
        lowestFactor: "2.897",
        largestDeflection: "0.42 mm",
        lowestMode: "46.5 Hz",
        hotspotsClosed: "2 of 3",
        hotspotsOpen: "1",
      })
    }

    expect(shownIn(FEA_RESULTS, "results", "SIM-05", { results: turned })).toEqual(
      {
        part: "Drum Guard & Discharge Hood",
        yield: "215",
        factor: "2.897",
        allowed: "1",
        result: "Pass",
      }
    )
    expect(liveValues(FEA_RESULTS, {}, workOf({ charter: {} }))).toMatchObject({
      casesPassed: "0 of 0",
      lowestFactor: "-",
      largestDeflection: "-",
      lowestMode: "-",
    })
  })
})

describe("the hotspots", () => {
  it("take the factor and the mode of their case, also as it is typed", () => {
    expect(shownIn(FEA_RESULTS, "hotspots", "OPT-03")).toEqual({
      factorAfter: "2.897",
      modeAfter: "46.5",
    })
    expect(
      shownIn(FEA_RESULTS, "hotspots", "OPT-03", {
        results: result("SIM-05", { stress: 100, mode: null }),
      })
    ).toEqual({ factorAfter: "2.15", modeAfter: "-" })
  })

  it("are given to later phases with their change and status", () => {
    expect(hotspotsOf(workOf())[2]).toEqual({
      id: "OPT-03",
      loadCase: "SIM-05",
      hotspot: "Drum guard, 24.2 Hz",
      change:
        "Thickened SS304 hood 1.5 -> 2.0 mm & added 3rd mount tab (>45 Hz)",
      owners: ["DE", "AN"],
      status: "Re-Run Pending",
      factorBefore: 1.65,
      factorAfter: 2.897574,
      modeAfter: 46.5,
      isClosed: false,
    })
  })
})

describe("G-4.1", () => {
  it.each<[string, Given, string, string | undefined]>([
    ["the sample", {}, "6 of 6", undefined],
    [
      "one that is not locked",
      { charter: material("VVM-03", { locked: NO }) },
      "5 of 6",
      "Not locked: VVM-03.",
    ],
    [
      "one with an empty cell",
      { charter: material("VVM-03", { elastic: null }) },
      "5 of 6",
      "Not locked: VVM-03.",
    ],
    [
      "one with a Poisson that cannot be",
      { charter: material("VVM-03", { poisson: 0.5 }) },
      "5 of 6",
      "Not locked: VVM-03.",
    ],
    [
      "a low target",
      { charter: material("VVM-02", { targetFactor: 1.5 }) },
      "5 of 6",
      "Target factor below 2.0: VVM-02.",
    ],
    [
      "a higher limit",
      { limits: { min_safety_factor: 2.5 } },
      "0 of 6",
      "Target factor below 2.5: VVM-01, VVM-02, VVM-03, VVM-04, VVM-05 and 1 more.",
    ],
    [
      "too few",
      { charter: without(charter, "materials", ["VVM-06"]) },
      "5 of 5",
      "5 of 6 materials.",
    ],
    [
      "too few and one open",
      {
        charter: without(material("VVM-03", { locked: NO }), "materials", [
          "VVM-06",
        ]),
      },
      "4 of 5",
      "5 of 6 materials. Not locked: VVM-03.",
    ],
    ["nothing", { charter: {} }, "0 of 0", "0 of 6 materials."],
  ])("with %s", (_, given, found, problem) => {
    expect(run("G-4.1", given)).toEqual({ found, ...(problem && { problem }) })
  })

  it("asks no part of a material", () => {
    expect(
      run("G-4.1", { charter: material("VVM-01", { parts: "" }) }).problem
    ).toBeUndefined()
  })
})

describe("G-4.2", () => {
  const unready: Cells[] = [
    { deFeatured: NO },
    { bcsLocked: NO },
    { loads: "" },
    { maxDeflection: 0 },
    { material: "VVM-09" },
  ]

  const still = ["SIM-02", "SIM-05"].reduce(
    (payload, id) => changed(payload, "cases", id, { methods: "Static" }),
    charter
  )

  it.each<[string, Given, string, string | undefined]>([
    ["the sample", {}, "6 of 6", undefined],
    ...unready.map((cells): [string, Given, string, string] => [
      JSON.stringify(cells),
      { charter: loadCase("SIM-04", cells) },
      "5 of 6",
      "Not ready: SIM-04.",
    ]),
    [
      "no vibration",
      { charter: still },
      "6 of 6",
      "No case checks vibration. Pick Modal or Harmonic for at least one.",
    ],
    [
      "too few",
      { charter: without(charter, "cases", ["SIM-06"]) },
      "5 of 5",
      "5 of 6 load cases.",
    ],
  ])("with %s", (_, given, found, problem) => {
    expect(run("G-4.2", given)).toEqual({ found, ...(problem && { problem }) })
  })

  it("passes with Modal alone or Harmonic alone", () => {
    for (const methods of ["Modal", "Harmonic"]) {
      expect(
        run("G-4.2", {
          charter: changed(still, "cases", "SIM-01", { methods }),
        }).problem
      ).toBeUndefined()
    }
  })

  it("takes any load, as it has no records of the third phase", () => {
    expect(
      run("G-4.2", { charter: loadCase("SIM-04", { loads: "LD-99" }) }).problem
    ).toBeUndefined()
  })
})

describe("G-4.5", () => {
  const many = Array.from({ length: 8 }, (_, index) => `SIM-0${index + 1}`)

  const eight = {
    ...charter,
    cases: many.map((id) => ({ ...tableOf(charter, "cases")[0], id })),
  }

  it.each<[string, Given, string, string | undefined]>([
    ["the sample", {}, "6 of 6, lowest FoS 2.897", undefined],
    [
      "a low mode",
      { results: result("SIM-05", { mode: 24.2 }) },
      "5 of 6, lowest FoS 2.897",
      "SIM-05 has a first mode of 24.2 Hz, below 30 Hz.",
    ],
    [
      "more stress",
      { results: result("SIM-01", { stress: 145.1 }) },
      "5 of 6, lowest FoS 1.998",
      "SIM-01 has a safety factor of 1.998, below 2.0.",
    ],
    [
      "too much bending",
      { results: result("SIM-01", { deflection: 0.51 }) },
      "5 of 6, lowest FoS 2.897",
      "SIM-01 bends 0.51 mm, more than 0.5 mm.",
    ],
    [
      "a missing number",
      { results: result("SIM-06", { stress: null }) },
      "5 of 6, lowest FoS 2.897",
      "Not complete: SIM-06.",
    ],
    [
      "two things wrong in one case, and a missing one",
      {
        results: changed(
          result("SIM-05", { mode: 24.2, deflection: 1.2 }),
          "results",
          "SIM-06",
          { deflection: null }
        ),
      },
      "4 of 6, lowest FoS 2.897",
      "SIM-05 bends 1.2 mm, more than 1 mm. SIM-05 has a first mode of 24.2 Hz, below 30 Hz. Not complete: SIM-06.",
    ],
    [
      "higher limits",
      { limits: { min_first_mode: 50, min_safety_factor: 2.9 } },
      "5 of 6, lowest FoS 2.897",
      "SIM-05 has a safety factor of 2.897, below 2.9. SIM-05 has a first mode of 46.5 Hz, below 50 Hz.",
    ],
    [
      "too few",
      { charter: without(charter, "cases", ["SIM-06"]) },
      "5 of 5, lowest FoS 2.897",
      "5 of 6 load cases.",
    ],
    [
      "nothing typed",
      { results: {} },
      "0 of 6",
      "Not complete: SIM-01, SIM-02, SIM-03, SIM-04, SIM-05 and 1 more.",
    ],
    [
      "eight that fail",
      {
        charter: eight,
        results: {
          results: many.map((id) => ({ id, stress: 200, deflection: 0.1 })),
        },
      },
      "0 of 8, lowest FoS 1.45",
      `${many
        .slice(0, 5)
        .map((id) => `${id} has a safety factor of 1.45, below 2.0`)
        .join(". ")} and 3 more.`,
    ],
  ])("with %s", (_, given, found, problem) => {
    expect(run("G-4.5", given)).toEqual({ found, ...(problem && { problem }) })
  })

  it("names a case added on P4.1 and forgets the results of a removed one", () => {
    const seven = {
      ...charter,
      cases: [
        ...tableOf(charter, "cases"),
        { ...tableOf(charter, "cases")[0], id: "SIM-07" },
      ],
    }

    expect(run("G-4.5", { charter: seven }).problem).toBe(
      "Not complete: SIM-07."
    )
    expect(
      run("G-4.5", {
        results: {
          ...results,
          results: [
            ...tableOf(results, "results"),
            { id: "SIM-07", stress: 900, deflection: 9 },
          ],
        },
      })
    ).toEqual({ found: "6 of 6, lowest FoS 2.897" })
  })
})

describe("G-4.6", () => {
  const settled = hotspot("OPT-03", { status: CLOSED })

  it.each<[string, Given, string, string | undefined]>([
    ["the sample", {}, "2 of 3", "Not closed: OPT-03."],
    ["all closed", { results: settled }, "3 of 3", undefined],
    [
      "one closed on a case that fails",
      { results: changed(settled, "results", "SIM-05", { mode: 24.2 }) },
      "2 of 3",
      "Not closed: OPT-03.",
    ],
    [
      "one closed on a removed case",
      { results: hotspot("OPT-01", { loadCase: "SIM-09" }, settled) },
      "2 of 3",
      "Not closed: OPT-01.",
    ],
    [
      "one with an empty cell",
      { results: hotspot("OPT-01", { change: "" }, settled) },
      "2 of 3",
      "Not closed: OPT-01.",
    ],
    [
      "too few",
      { results: without(settled, "hotspots", ["OPT-03"]) },
      "2 of 2",
      "2 of 3 hotspots.",
    ],
    [
      "none",
      { results: without(settled, "hotspots", ["OPT-01", "OPT-02", "OPT-03"]) },
      "0 of 0",
      "0 of 3 hotspots.",
    ],
  ])("with %s", (_, given, found, problem) => {
    expect(run("G-4.6", given)).toEqual({ found, ...(problem && { problem }) })
  })
})

describe("the checks", () => {
  it("say what is needed, with the limits as they are", () => {
    const limits = {
      ...startingLimits,
      min_safety_factor: 2.5,
      min_first_mode: 45,
    }

    expect(
      gateOf("02D").checks.map(({ id, needed }) => [id, needed(limits)])
    ).toEqual([
      ["G-4.1", "At least 6, all locked. Target factor at least 2.5"],
      [
        "G-4.2",
        "At least 6, all de-featured with BCs locked, one or more with Modal or Harmonic",
      ],
      ["G-4.3", "At least 5, each complete and delta below 5%"],
      ["G-4.4", "At least 5, each complete and variance at most 5%"],
      [
        "G-4.5",
        "At least 6, all pass. Safety factor at least 2.5, first mode at least 45 Hz",
      ],
      ["G-4.6", "At least 3, all closed on a case that passes"],
    ])
  })

  it("read a limit that starts on 30 Hz and takes any number above 0", () => {
    expect(limitOf("min_first_mode")).toMatchObject({
      name: "Minimum first natural frequency",
      unit: "Hz",
      rule: "at_least",
      startsOn: 30,
    })

    const { value } = limitFieldsOf("min_first_mode").shape

    expect(value.safeParse("0.5").data).toBe(0.5)
    expect(value.safeParse("0").error?.issues[0]?.message).toBe(
      "Enter a number above 0."
    )
  })
})

describe("wrong answers", () => {
  it("has none in the sample", () => {
    expect(wrong(VV_CHARTER)).toEqual([])
    expect(wrong(FEA_RESULTS)).toEqual([])
  })

  it.each([
    ["poisson", 0, "Enter a number above 0 and below 0.5."],
    ["poisson", 0.5, "Enter a number above 0 and below 0.5."],
    ["poisson", -0.1, "Enter a number above 0 and below 0.5."],
    ["targetFactor", 1.5, "Enter 2.0 or more."],
    ["elastic", 0, "Enter a number above 0."],
    ["yield", -1, "Enter a number above 0."],
  ])("says of a material's %s of %d", (column, value, message) => {
    expect(
      wrong(VV_CHARTER, { charter: material("VVM-01", { [column]: value }) })
    ).toEqual([["VVM-01", column, message]])
  })

  it("follows the project's minimum safety factor", () => {
    const given = {
      charter: material("VVM-01", { targetFactor: 1.5 }),
      limits: { min_safety_factor: 1.75 },
    }

    expect(wrong(VV_CHARTER, given)).toEqual([
      ["VVM-01", "targetFactor", "Enter 1.75 or more."],
    ])
    expect(
      wrong(VV_CHARTER, { ...given, limits: { min_safety_factor: 1.5 } })
    ).toEqual([])
  })

  it("says so of a deflection of 0 on P4.1", () => {
    expect(
      wrong(VV_CHARTER, { charter: loadCase("SIM-02", { maxDeflection: 0 }) })
    ).toEqual([["SIM-02", "maxDeflection", "Enter a number above 0."]])
  })

  it.each([
    ["SIM-01", "stress", 0, "Enter a number above 0."],
    ["SIM-01", "deflection", -0.1, "Enter 0 or more."],
    ["SIM-03", "mode", 0, "Enter a number above 0."],
    ["SIM-02", "mode", null, "Enter the first mode."],
    ["SIM-05", "mode", null, "Enter the first mode."],
  ])("says of the %s %s of %s", (id, column, value, message) => {
    const found = wrong(FEA_RESULTS, { results: result(id, { [column]: value }) })

    expect(found).toContainEqual([id, column, message])
  })

  it("asks no first mode of a case without vibration", () => {
    expect(
      wrong(FEA_RESULTS, { results: result("SIM-03", { mode: null }) })
    ).toEqual([])
  })

  it("says so of a hotspot that is closed on a case that does not pass", () => {
    const failing = result("SIM-05", { mode: 24.2 })
    const closed = hotspot("OPT-03", { status: CLOSED }, failing)

    expect(wrong(FEA_RESULTS, { results: failing })).toEqual([])
    expect(wrong(FEA_RESULTS, { results: closed })).toEqual([
      ["OPT-03", "status", "SIM-05 does not pass yet."],
    ])
    expect(
      wrong(FEA_RESULTS, { results: hotspot("OPT-03", { factorBefore: 0 }) })
    ).toEqual([["OPT-03", "factorBefore", "Enter a number above 0."]])
  })

  it("says so of a removed material at both cases, of a removed load case, and of too few rows", () => {
    expect(
      typedProblems(
        VV_CHARTER,
        without(charter, "materials", ["VVM-03"]),
        {
          // The lists of the third phase are the page's to fill in.
          fields: vvCharter.fields.map((field) =>
            field.type === "table"
              ? {
                  ...field,
                  columns: field.columns.filter(
                    ({ key }) => key !== "loads" && key !== "parts"
                  ),
                }
              : field
          ),
        },
        workOf()
      )
    ).toEqual([
      ...[2, 4].map((row) => ({
        field: "cases",
        row,
        column: "material",
        message: "VVM-03 is not one of the options",
      })),
      { field: "materials", message: "Add at least 6 rows." },
    ])
  })
})

describe("the screens", () => {
  it("read the screens their rows follow, and break no pick by ID", () => {
    expect(screensRead(FEA_RESULTS)).toEqual([VV_CHARTER])
    expect(brokenIdPicks(registeredTools)).toEqual([])
  })

  it("keep every pick when a row is removed", () => {
    const table = vvCharter.fields.find(({ key }) => key === "cases")!

    expect(
      table.type === "table" &&
        withoutRow(
          table.columns,
          [{ material: "VVM-01" }, { material: "VVM-03" }],
          0
        )
    ).toEqual([{ material: "VVM-03" }])
  })

  describe("in production", () => {
    afterEach(() => {
      vi.unstubAllEnvs()
      vi.resetModules()
    })

    it.each([
      [
        "production",
        [VV_CHARTER, MESH_PARITY, FEA_RESULTS],
        ["G-4.1", "G-4.2", "G-4.3", "G-4.4", "G-4.5", "G-4.6"],
      ],
      [
        "development",
        [VV_CHARTER, MESH_PARITY, FEA_RESULTS],
        ["G-4.1", "G-4.2", "G-4.3", "G-4.4", "G-4.5", "G-4.6"],
      ],
    ])("%s has the screens %o", async (environment, screens, checks) => {
      vi.resetModules()
      vi.stubEnv("NODE_ENV", environment)

      const { allTools } = await import("@/workbooks")
      const { workbookTools } = await import("@/server/workbook-tools")
      const gates = await import("@/lib/gates")

      expect(
        allTools.flatMap(({ id, workbook }) => (workbook === "02D" ? id : []))
      ).toEqual(screens)
      expect(workbookTools["02D"] ?? []).toEqual(screens)
      expect(gates.gateOf("02D").checks.map(({ id }) => id)).toEqual(checks)
    })
  })
})
