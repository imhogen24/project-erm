import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import {
  ANALYSIS_AND_NCR,
  DOE_PLAN,
  PRE_TEST,
  RAW_TEST_DATA,
} from "@/lib/tool-id"
import { DATA, PRE, withNumber, withRow } from "@/samples/test-data"
import { loosePreTest, runLeftOut } from "@/scripts/db/samples/rdp-495"
import { sampleDoePlanSaved } from "@/scripts/db/seed-experiments"
import {
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
} from "@/server/ai-check/testing-rules"
import { withStarts } from "@/server/limits/read-limits"

import {
  CHECK_MISSES_TARGET,
  LEFT_OUT_FOR_RESULT,
  LEVEL_NOT_REACHED,
  NOT_EXACT_ENOUGH,
} from "./ai-check"
import { isMissed } from "./missed-levels"
import { EXCLUDED, VALID } from "./run-log-table"
import { measuredExactly } from "./test-checks"

const onPre = (values: JsonObject, limit?: number) =>
  rulesOn(
    PRE_TEST,
    { [PRE_TEST]: values },
    limit === undefined ? {} : { max_relative_uncertainty: limit }
  )

const onData = (values: JsonObject, plan = sampleDoePlanSaved) =>
  rulesOn(RAW_TEST_DATA, { [RAW_TEST_DATA]: values, [DOE_PLAN]: plan })

const unc = (id: string, cells: JsonObject) =>
  withRow(PRE, "uncertainty", id, cells)

describe("which screens of 04F have the helper", () => {
  it("is on the checks and the log, not on the plan or the analysis", () => {
    expect(screenAiCheckOf(PRE_TEST)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(RAW_TEST_DATA)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(DOE_PLAN)).toBeUndefined()
    expect(screenAiCheckOf(ANALYSIS_AND_NCR)).toBeUndefined()
  })
})

describe("P6.2, not exact enough", () => {
  const said = (cells: JsonObject) =>
    onPre(unc("UNC-04", cells)).said(NOT_EXACT_ENOUGH)

  it("says how much, the limit and the larger part", () => {
    expect(onPre(PRE).warnings).toEqual([])
    expect(said({ typeB: 0.4 })).toEqual([])
    expect(onPre(unc("UNC-04", { typeB: 0.8 })).warnings).toEqual([
      {
        kind: NOT_EXACT_ENOUGH,
        place: {
          type: "rowCell",
          field: "uncertainty",
          rowId: "UNC-04",
          column: "typeB",
        },
        key: "UNC-04",
        sentence:
          "UNC-04 has a relative uncertainty of 4.16%. The limit is 3.5%. Its larger part is Type B, 0.8.",
      },
    ])
    expect(said({ typeA: 0.8, typeB: 0.4 })[0]).toContain(
      "Its larger part is Type A, 0.8."
    )
    expect(said({ typeA: 0.8, typeB: 0.8 })).toEqual([
      "UNC-04 has a relative uncertainty of 5.39%. The limit is 3.5%.",
    ])
  })

  it("agrees with CHK-04, at exactly 3.5% and on another limit", () => {
    // 2 × 1.75 / 100 is 3.5%.
    const at = (typeB: number) =>
      unc("UNC-04", { nominal: 100, typeA: 0, typeB })

    const agree = (values: JsonObject, limit = 3.5) => {
      const { problem = "" } = measuredExactly.run({
        records: { [PRE_TEST]: values },
        limits: withStarts({ max_relative_uncertainty: limit }),
      })

      const { warnings } = onPre(values, limit)

      expect(problem.includes("UNC-")).toBe(warnings.length > 0)

      return warnings.map(({ key }) => key)
    }

    expect(agree(at(1.75))).toEqual([])
    expect(agree(at(1.751))).toEqual(["UNC-04"])
    expect(agree(PRE, 3)).toEqual(["UNC-05"])
  })

  it("leaves out a quantity that is not complete", () => {
    expect(said({ typeB: 0.8, quantity: "" })).toEqual([])
  })
})

describe("P6.2, a check that does not meet its target", () => {
  const loose = savedAs(PRE_TEST, loosePreTest)

  const note = noteAt(CHECK_MISSES_TARGET, ["checks", "PRE-04", "actual"], {
    quote: "58°C max guard",
  })

  it("keeps it on a cleared check, resting on target and Cleared?", () => {
    expect(onPre(loose).leftOf([note])).toMatchObject([
      {
        mode: "note",
        rowId: "PRE-04",
        held: {
          actual: "58°C max guard",
          target: "Surface <55°C",
          cleared: "Yes",
        },
        reason: "The actual value does not meet the target. Check it again.",
      },
    ])
  })

  it("drops it on a check that is not cleared, or at another cell", () => {
    for (const cleared of ["No", null]) {
      expect(
        onPre(withRow(loose, "checks", "PRE-04", { cleared })).leftOf([note])
      ).toEqual([])
    }

    expect(
      onPre(loose).leftOf([
        { ...note, cells: [{ cell: "target", value: null }] },
      ])
    ).toEqual([])
  })

  it("sends all but the owners, and changes no cell", () => {
    const rules = onPre({
      ...withRow(loose, "checks", "PRE-01", { owner: "SECRET OWNER" }),
      rigPhoto: "SECRET PHOTO",
    })

    expect(rules.text).toContain("Surface <55°C")
    expect(rules.text).toContain("Biomass Fuel Mass Rate")
    expect(rules.text).toContain("4.16")
    expect(rules.text).toMatch(/\[[^\]]*uncertainty[^\]]*\] 3\.5%/i)
    expect(rules.text).not.toMatch(/SECRET|owner|CAL-THM/i)

    for (const each of rules.leftOf(changesEverywhere(rules))) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})

describe("P6.3, a level that was not reached", () => {
  const reachedAt = (factor: string, run: string, value?: number) =>
    withNumber(DATA, "reached", factor, run, value)

  it.each([
    ["RUN-08", "FAC-01", 149.9, []],
    [
      "RUN-08",
      "FAC-01",
      141,
      ["RUN-08 reached 141 °C for FAC-01. The plan says 150 °C."],
    ],
    // Exactly 5%, on both sides.
    ["RUN-08", "FAC-01", 142.5, []],
    ["RUN-08", "FAC-01", 157.5, []],
    [
      "RUN-08",
      "FAC-01",
      142.4,
      ["RUN-08 reached 142.4 °C for FAC-01. The plan says 150 °C."],
    ],
    ["RUN-06", "FAC-02", 804, []],
    ["RUN-08", "FAC-01", undefined, []],
  ])("%s at %s with %s", (run, factor, value, sentences) => {
    expect(
      onData(reachedAt(factor, run, value)).said(LEVEL_NOT_REACHED)
    ).toEqual(sentences)
  })

  it("is at the cell of the grid, and has none in the sheet", () => {
    expect(onData(DATA).warnings).toEqual([])
    expect(onData(reachedAt("FAC-01", "RUN-08", 141)).warnings).toMatchObject([
      {
        place: {
          type: "gridCell",
          field: "reached",
          itemId: "FAC-01",
          rowId: "RUN-08",
          column: "value",
        },
        key: "RUN-08 FAC-01",
      },
    ])
  })

  it("leaves out an excluded run and a planned level of 0", () => {
    const low = reachedAt("FAC-01", "RUN-08", 141)

    expect(
      onData(withRow(low, "log", "RUN-08", { status: EXCLUDED })).warnings
    ).toEqual([])
    expect(
      onData(withRow(low, "log", "RUN-08", { status: "Flagged" })).warnings
    ).toHaveLength(1)
    expect(isMissed(0, 5)).toBe(false)
    expect(isMissed(-100, -94)).toBe(true)
    expect(
      onData(
        reachedAt("FAC-01", "RUN-08", 30),
        withNumber(sampleDoePlanSaved, "levels", "FAC-01", "RUN-08", 0)
      ).warnings
    ).toEqual([])
  })
})

describe("P6.3, a run left out for its result", () => {
  const values = { ...DATA, ...runLeftOut }

  const note = noteAt(LEFT_OUT_FOR_RESULT, ["log", "RUN-03", "why"], {
    quote: "too high for our target",
  })

  it("keeps it on an excluded run", () => {
    expect(onData(values).leftOf([note])).toMatchObject([
      {
        mode: "note",
        rowId: "RUN-03",
        held: {
          status: EXCLUDED,
          why: "The moisture was too high for our target",
        },
        reason: "A run may only be left out when something went wrong in it.",
      },
    ])
  })

  it("drops it on a run that is not excluded", () => {
    for (const status of [VALID, "Flagged"]) {
      expect(
        onData(withRow(values, "log", "RUN-03", { status })).leftOf([note])
      ).toEqual([])
    }
  })

  it("tells the AI that a power cut or a broken sensor is a good reason", () => {
    expect(onData(values).rule.instructions).toMatch(
      /power cut or a broken sensor is a good reason/
    )
  })

  it("sends the log, and the levels planned and reached", () => {
    const rules = onData(values)

    for (const sent of [
      "[FAC-01 planned] 150 °C",
      "[FAC-01 reached] 141 °C",
      "too high for our target",
      "INS-01, INS-03, INS-05",
    ]) {
      expect(rules.text).toContain(sent)
    }

    expect(rules.text).not.toMatch(/owner|certificate|CAL-THM/i)

    for (const each of rules.leftOf(changesEverywhere(rules))) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})
