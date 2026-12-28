import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues } from "@/lib/live-values"
import { AT_LEAST, AT_MOST, BETWEEN } from "@/lib/spec-lists"
import { ANALYSIS_AND_NCR } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  ANALYSIS,
  DATA,
  PRE,
  withNumber,
  withoutRow,
  withRow,
  work,
} from "@/samples/test-data"
import { sampleDoePlanSaved } from "@/scripts/db/seed-experiments"

import { analysisAndNcr } from "./analysis-and-ncr"
import { IF_REFUTED, JUDGED_ON } from "./doe-tables"
import { mainEffects, numberShown, outcomeOf, verdictsOf } from "./verdicts"

type Given = NonNullable<Parameters<typeof work>[0]>

const PLAN = sampleDoePlanSaved

const moisture = (run: string, value: number | undefined, data = DATA) =>
  withNumber(data, "measured", "VAR-02", run, value)

const withStatus = (status: string, ids: readonly string[], data = DATA) =>
  ids.reduce(
    (held, id) => withRow(held, "log", id, { status, why: "Feeder stopped" }),
    data
  )

const excluded = (ids: readonly string[], data = DATA) =>
  withStatus("Excluded", ids, data)

const hypothesis = (id: string, cells: JsonObject, plan = PLAN) =>
  withRow(plan, "hypotheses", id, cells)

const judged = (given: Given = {}) => verdictsOf(work(given).records)

const of = (id: string, given: Given = {}) =>
  judged(given).find((each) => each.id === id)!

const outcome = (given: Given = {}) => outcomeOf(judged(given))

const shown = ({ analysis = ANALYSIS, ...given }: Given = {}) =>
  liveValues(ANALYSIS_AND_NCR, analysis, work({ analysis, ...given }))!

const check = (id: "CHK-06" | "CHK-07", given: Given = {}) => {
  const { found, problem, note } = gateOf("04F")
    .checks.find((each) => each.id === id)!
    .run(work(given))

  return { found, problem, note }
}

const ncr = (id: string, cells: JsonObject) =>
  withRow(ANALYSIS, "ncrs", id, cells)

const ALL_IDS = tableOf(DATA, "log").map(({ id }) => String(id))

describe("the verdicts", () => {
  it.each([
    ["EXP-01", 4, 11, 10.3, 11.7, 11.7, "Every run: At most 12 % WB"],
    ["EXP-02", 10, 3.79, 2.8, 4.8, 4.8, "Every run: At most 5 %"],
    [
      "EXP-03",
      4,
      4.010407,
      3.852987,
      4.183014,
      4.010407,
      "Mean of the runs: At most 4.2 MJ/kg H2O",
    ],
    [
      "EXP-04",
      2,
      11.85,
      11.8,
      11.9,
      0.1,
      "Difference between runs: At most 0.3 % WB",
    ],
  ])(
    "of %s has the numbers of the sheet",
    (id, used, mean, lowest, highest, found, target) => {
      expect(of(id)).toMatchObject({
        used,
        planned: used,
        mean,
        lowest,
        highest,
        found: [found],
        target,
        verdict: "Supported",
      })
    }
  )

  it("take the target itself as met, and look at every run and not the mean", () => {
    expect(of("EXP-01", { data: moisture("RUN-08", 12) }).verdict).toBe(
      "Supported"
    )
    expect(of("EXP-01", { data: moisture("RUN-08", 12.3) })).toMatchObject({
      verdict: "Refuted",
      mean: 11.15,
      found: [12.3],
    })
  })

  it.each(["Excluded", "Flagged"])("leave out a run that is %s", (status) => {
    const data = withStatus("Excluded", [], moisture("RUN-08", 12.3))

    expect(
      of("EXP-01", { data: withStatus(status, ["RUN-08"], data) })
    ).toMatchObject({ verdict: "Supported", used: 3, planned: 4 })
  })

  it("leave out a valid run without a number", () => {
    expect(of("EXP-01", { data: moisture("RUN-08", undefined) })).toMatchObject(
      { verdict: "Supported", used: 3, planned: 4 }
    )
  })

  it("are none with fewer than 2 runs, and some with 2", () => {
    const three = ["RUN-06", "RUN-08", "RUN-09"]

    expect(of("EXP-01", { data: excluded(three) })).toMatchObject({
      verdict: "No verdict",
      used: 1,
      planned: 4,
      found: [],
      foundText: "-",
    })
    expect(of("EXP-01", { data: excluded(three.slice(1)) }).verdict).toBe(
      "Supported"
    )
  })

  it("are none for a hypothesis that is not complete, or whose response is gone", () => {
    const changes: JsonObject[] = [
      { target: null },
      { statement: "" },
      { response: "VAR-09" },
      { levelOf: "FAC-09" },
    ]

    for (const cells of changes) {
      expect(of("EXP-01", { plan: hypothesis("EXP-01", cells) }).verdict).toBe(
        "No verdict"
      )
    }
  })

  it("judge the difference and the standard deviation of the center points", () => {
    expect(of("EXP-04", { data: moisture("RUN-10", 12.3) })).toMatchObject({
      verdict: "Refuted",
      found: [0.4],
    })
    expect(
      of("EXP-04", {
        plan: hypothesis("EXP-04", { judgedOn: JUDGED_ON.deviation }),
      })
    ).toMatchObject({ found: [0.070711], verdict: "Supported" })
  })

  it.each([
    [AT_LEAST, 10.3, undefined, [10.3], "Supported"],
    [AT_LEAST, 10.4, undefined, [10.3], "Refuted"],
    [AT_MOST, 11.6, undefined, [11.7], "Refuted"],
    [BETWEEN, 10.3, 11.7, [10.3, 11.7], "Supported"],
    // Either end outside is enough.
    [BETWEEN, 10.4, 12, [10.3, 11.7], "Refuted"],
    [BETWEEN, 10, 11.6, [10.3, 11.7], "Refuted"],
  ])(
    "compare every run with %s %s %s",
    (comparison, target, upTo, found, verdict) => {
      expect(
        of("EXP-01", {
          plan: hypothesis("EXP-01", {
            comparison,
            target,
            upTo: upTo ?? null,
          }),
        })
      ).toMatchObject({ found, verdict })
    }
  )

  it("shows both ends of Between with the unit", () => {
    expect(
      of("EXP-01", {
        plan: hypothesis("EXP-01", {
          comparison: BETWEEN,
          target: 10,
          upTo: 12,
        }),
      }).foundText
    ).toBe("10.30 to 11.70 % WB")
  })

  it("compare six decimals and not what is shown", () => {
    const plan = hypothesis("EXP-03", { target: 4.0104 })

    // It would read 4.01, which is within.
    expect(of("EXP-03", { plan })).toMatchObject({
      verdict: "Refuted",
      foundText: "4.010407 MJ/kg H2O",
    })
    // A difference of decimals leaves 0.0999… behind.
    expect(
      of("EXP-04", { plan: hypothesis("EXP-04", { target: 0.1 }) }).verdict
    ).toBe("Supported")
  })

  it("show at least two decimals and at most three", () => {
    expect([11, 0.070711, -0.25601, undefined].map(numberShown)).toEqual([
      "11.00",
      "0.071",
      "-0.256",
      "-",
    ])
  })
})

describe("the outcome", () => {
  const all = (ifRefuted: string) =>
    ["EXP-01", "EXP-04"].reduce(
      (plan, id) => hypothesis(id, { ifRefuted }, plan),
      PLAN
    )

  it("follows what the team said before testing", () => {
    const both = moisture("RUN-10", 12.3, moisture("RUN-08", 12.3))

    expect(outcome()).toBe("Idea supported")
    expect(outcome({ data: moisture("RUN-08", 12.3) })).toBe("Idea disproved")
    expect(outcome({ data: moisture("RUN-10", 12.3) })).toBe(
      "Idea partly supported"
    )
    expect(outcome({ data: both })).toBe("Idea disproved")
    expect(outcome({ data: both, plan: all(IF_REFUTED.changes) })).toBe(
      "Idea partly supported"
    )
  })

  it("is not there while a verdict is missing, whatever the others say", () => {
    // EXP-04 has one run left, and EXP-01 is refuted.
    const data = excluded(["RUN-10"], moisture("RUN-08", 12.3))

    expect(of("EXP-01", { data }).verdict).toBe("Refuted")
    expect(outcome({ data })).toBeUndefined()
    expect(shown({ data }).outcome).toBe("-")
    expect(outcome({ plan: { ...PLAN, hypotheses: [] } })).toBeUndefined()
  })
})

describe("the main effects", () => {
  const effect = (factor: string, response: string, given: Given = {}) => {
    const { low, center, high, effect } = mainEffects(work(given).records).find(
      (each) => each.factor.id === factor && each.response.id === response
    )!

    return [low, center, high, effect]
  }

  it.each([
    ["FAC-01", "VAR-02", [13.55, 11.85, 11, -2.55]],
    ["FAC-02", "VAR-02", [11.55, 11.85, 13, 1.45]],
    ["FAC-03", "VAR-02", [12.5, 11.85, 12.05, -0.45]],
    ["FAC-01", "VAR-03", [3, 3.85, 4.55, 1.55]],
    ["FAC-01", "CAL-02", [4.266417, 4.028935, 4.010407, -0.25601]],
  ])("of %s on %s are those of the sheet", (factor, response, numbers) => {
    expect(effect(factor, response)).toEqual(numbers)
  })

  it("have a row for each factor with each response a hypothesis names, once", () => {
    expect(
      mainEffects(work().records).map(
        ({ factor, response }) => `${factor.id} ${response.id}`
      )
    ).toEqual(
      ["FAC-01", "FAC-02", "FAC-03"].flatMap((factor) =>
        ["VAR-02", "VAR-03", "CAL-02"].map(
          (response) => `${factor} ${response}`
        )
      )
    )
  })

  it("go by the level that was planned, over the valid runs alone", () => {
    // Reached 149.8 and not 150, as the sheet has it, and still at the high level.
    expect(
      effect("FAC-01", "VAR-02", {
        data: withNumber(DATA, "reached", "FAC-01", "RUN-06", 131),
      })
    ).toEqual([13.55, 11.85, 11, -2.55])
    expect(effect("FAC-01", "VAR-02", { data: excluded(["RUN-09"]) })[2]).toBe(
      11.233333
    )
  })

  it("have none at a level without a valid run", () => {
    expect(
      effect("FAC-01", "VAR-02", { data: excluded(["RUN-05", "RUN-10"]) })
    ).toEqual([13.55, undefined, 11, -2.55])
    expect(
      effect("FAC-01", "VAR-02", {
        data: excluded(["RUN-06", "RUN-07", "RUN-08", "RUN-09"]),
      })
    ).toEqual([13.55, 11.85, undefined, undefined])
  })
})

describe("the screen", () => {
  it("shows the example of the sheet", () => {
    const { verdicts, effects, ...rest } = shown()

    expect(tableOf({ verdicts: verdicts! }, "verdicts")[0]).toEqual({
      hypothesis: "EXP-01",
      response: "Final Outlet Flour Moisture",
      runs: "High level of FAC-01",
      target: "Every run: At most 12 % WB",
      used: "4 of 4",
      mean: "11.00",
      lowest: "10.30",
      highest: "11.70",
      found: "11.70 % WB",
      ifRefuted: "Disproves the idea",
      verdict: "Supported",
    })
    expect(tableOf({ effects: effects! }, "effects")[0]).toEqual({
      factor: "FAC-01 Dryer Inlet Air Temperature",
      response: "VAR-02 Final Outlet Flour Moisture",
      low: "13.55",
      center: "11.85",
      high: "11.00",
      effect: "-2.55",
    })
    expect(rest).toMatchObject({
      noVerdict: "",
      supported: "4 of 4",
      outcome: "Idea supported",
      ncrsClosed: "3 of 3",
    })
  })

  it("says why there is no verdict", () => {
    const why = (given: Given) => shown(given).noVerdict

    expect(why({ data: excluded(["RUN-10"]) })).toBe(
      "EXP-04 needs at least 2 valid runs."
    )
    expect(why({ data: excluded(ALL_IDS) })).toBe(
      "EXP-01, EXP-02, EXP-03, EXP-04 need at least 2 valid runs each."
    )
    expect(why({ plan: hypothesis("EXP-02", { method: "" }) })).toBe(
      "EXP-02 is not complete on P6.1."
    )
    expect(why({ plan: { ...PLAN, hypotheses: [] } })).toBe(
      "P6.1 has no hypotheses yet."
    )
  })

  it("opens on a phase nobody has worked in", () => {
    expect(
      liveValues(ANALYSIS_AND_NCR, {}, work({ records: {} }))
    ).toMatchObject({
      verdicts: [],
      effects: [],
      supported: "0 of 4",
      outcome: "-",
      ncrsClosed: "-",
    })
  })

  it("sums the phase up in five lines, each as its checks say", () => {
    const lines = (given: Given = {}) =>
      tableOf({ summary: shown(given).summary! }, "summary").map(
        ({ outcome: said, status }) => [said, status]
      )

    expect(lines()).toEqual([
      ["10 runs planned, 5 of 5 checks cleared", "Passed"],
      ["Highest 3.24%", "Passed"],
      ["10 of 10 valid", "Passed"],
      ["4 of 4 supported, Idea supported", "Passed"],
      ["3 of 3 closed", "Passed"],
    ])
    expect(lines({ testPlan: "changed" })[0]![1]).toBe("Failed")
    expect(
      lines({ pre: withRow(PRE, "checks", "PRE-03", { cleared: "No" }) })[0]
    ).toEqual(["10 runs planned, 4 of 5 checks cleared", "Failed"])
    expect(
      lines({ pre: withRow(PRE, "uncertainty", "UNC-05", { typeA: 1 }) })[1]![1]
    ).toBe("Failed")
    expect(lines({ data: withStatus("Flagged", ["RUN-10"]) })[2]).toEqual([
      "9 of 10 valid",
      "Failed",
    ])
    expect(lines({ data: excluded(["RUN-10"]) })[3]).toEqual([
      "3 of 4 supported",
      "Failed",
    ])
    // A negative result is a result.
    expect(lines({ data: moisture("RUN-08", 12.3) })[3]).toEqual([
      "3 of 4 supported, Idea disproved",
      "Passed",
    ])
    expect(lines({ analysis: ncr("NCR-01", { status: "Open" }) })[4]).toEqual([
      "2 of 3 closed",
      "Failed",
    ])
    expect(
      lines({ analysis: { ...ANALYSIS, anyDeviation: "No", ncrs: [] } })[4]
    ).toEqual(["None", "Passed"])
  })
})

describe("CHK-06", () => {
  it("passes whatever the verdicts are, and names what is refuted", () => {
    expect(check("CHK-06")).toEqual({ found: "4 of 4 supported" })
    expect(check("CHK-06", { data: moisture("RUN-08", 12.3) })).toEqual({
      found: "3 of 4 supported",
      note: "Refuted: EXP-01. Idea disproved.",
    })
    expect(check("CHK-06", { data: moisture("RUN-10", 12.3) })).toEqual({
      found: "3 of 4 supported",
      note: "Refuted: EXP-04. Idea partly supported.",
    })
  })

  it("fails while a verdict is missing, or with too few hypotheses", () => {
    expect(
      check("CHK-06", {
        data: excluded(["RUN-06", "RUN-08", "RUN-09"]),
      }).problem
    ).toBe("No verdict yet: EXP-01, EXP-03.")
    expect(
      check("CHK-06", { plan: hypothesis("EXP-02", { target: null }) }).problem
    ).toBe("No verdict yet: EXP-02.")
    expect(
      check("CHK-06", { plan: withoutRow(PLAN, "hypotheses", "EXP-04") })
    ).toEqual({
      found: "3 of 4 supported",
      problem: "Only 3 of 4 hypotheses are complete.",
    })
  })
})

describe("CHK-07", () => {
  const found = (analysis: JsonObject) => check("CHK-07", { analysis })

  it("passes once everything is closed, and with nothing that went wrong", () => {
    expect(found(ANALYSIS)).toEqual({ found: "3 of 3" })
    expect(found({ ...ANALYSIS, anyDeviation: "No", ncrs: [] })).toEqual({
      found: "None",
    })
  })

  it.each([
    ["the question is not answered", { anyDeviation: "" }],
    ["nothing is saved", { anyDeviation: null, ncrs: null }],
  ])("fails while %s", (_, change) => {
    expect(found({ ...ANALYSIS, ...change }).problem).toBe(
      "Say whether anything went wrong."
    )
  })

  it("fails while the question and the log disagree", () => {
    expect(found({ ...ANALYSIS, anyDeviation: "No" }).problem).toBe(
      "The log below has a deviation."
    )
    expect(found({ ...ANALYSIS, ncrs: [] })).toEqual({
      found: "-",
      problem: "Add the deviation below.",
    })
  })

  it.each(["Open", "In Review"])("fails while one is %s", (status) => {
    expect(found(ncr("NCR-01", { status }))).toEqual({
      found: "2 of 3",
      problem: "Not closed: NCR-01.",
    })
  })

  it.each([
    "affected",
    "deviation",
    "cause",
    "action",
    "impact",
    "owner",
    "status",
  ])("fails while %s of one is empty", (column) => {
    expect(found(ncr("NCR-02", { [column]: "" })).problem).toBe(
      "Not complete yet: NCR-02."
    )
  })

  it("fails while one names a run, a check or an instrument that is gone", () => {
    for (const affected of ["RUN-99", "RUN-02, PRE-99", "INS-99"]) {
      expect(found(ncr("NCR-01", { affected })).problem).toBe(
        "Not complete yet: NCR-01."
      )
    }
  })
})

describe("the question over the log", () => {
  const said = (values: JsonObject) =>
    typedProblems(
      ANALYSIS_AND_NCR,
      values,
      // The lists of other screens are read by the server.
      { fields: analysisAndNcr.fields.filter(({ key }) => key !== "ncrs") },
      work({ analysis: values })
    )

  it("says where the two disagree, and nothing once they fit", () => {
    expect(said({ ...ANALYSIS, ncrs: [] })).toEqual([
      { field: "anyDeviation", message: "Add the deviation below." },
    ])
    expect(said({ ...ANALYSIS, anyDeviation: "No" })).toEqual([
      { field: "anyDeviation", message: "The log below has a deviation." },
    ])
    expect(said(ANALYSIS)).toEqual([])
    expect(said({ ...ANALYSIS, anyDeviation: "No", ncrs: [] })).toEqual([])
    // A new screen opens with no red on it.
    expect(said({})).toEqual([])
  })
})

describe("the bad result", () => {
  const result = (given: Given = {}) =>
    gateOf("04F").result!(work(given).records)

  it("is there only when the idea is disproved, and names what disproves it", () => {
    expect(result()).toBeUndefined()
    expect(gateOf("04F").result!({})).toBeUndefined()
    expect(result({ data: moisture("RUN-10", 12.3) })).toBeUndefined()
    expect(result({ data: moisture("RUN-08", 12.3) })).toEqual({
      result: "disproved",
      found: "Refuted: EXP-01",
      screen: ANALYSIS_AND_NCR,
    })
    // EXP-04 only changes the design.
    expect(
      result({ data: moisture("RUN-10", 12.3, moisture("RUN-08", 12.3)) })
        ?.found
    ).toBe("Refuted: EXP-01")
  })
})
