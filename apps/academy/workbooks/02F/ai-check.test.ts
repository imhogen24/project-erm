import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { BUILD_SAFETY, MASTER_BOM, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import {
  partWithDocument,
  sampleMasterBom,
  samplePartsDrawing,
} from "@/samples/parts"
import {
  prototypeSaved,
  sampleBuildSafety,
  sampleBuildSafetyPassed,
  sampleProtoKit,
  sampleTestedSpec,
  sampleTests,
  sampleTestsOfSheet,
} from "@/samples/prototype"
import { practiceHelper } from "@/server/ai/practice"
import { checkedScreenSuggestions } from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import { type ScreenAiAnswer, warningCheckSchema } from "@/server/ai-check/schema"
import { askedWarnings, checkedWarnings } from "@/server/ai-check/warnings"
import { withStarts } from "@/server/limits/read-limits"
import { masterBom } from "@/workbooks/02E/master-bom"

import {
  DOES_NOT_FIX_CAUSE,
  DOES_NOT_MEET_TARGET,
  FAILED_SAFETY_CHECK,
  FAILED_TEST,
  KIT_COSTS_LESS,
  KIT_COSTS_MORE,
  kinds02F,
  LOOKS_MORE_SERIOUS,
  NOT_PART_IN_PARTS_LIST,
  OPEN_CHANGE_ORDER,
  OPEN_DEVIATION,
  SAFETY_TEST_ADVICE,
} from "./ai-check"
import { buildSafety } from "./build-safety"
import { CLOSED, FAIL, MINOR, PASS, PENDING, YES } from "./lists"
import { protoKit } from "./proto-kit"
import { testVsSpec } from "./test-vs-spec"

const bomSaved = (payload: JsonObject = sampleMasterBom): JsonObject => ({
  parts: tableOf(payload, "parts").map((row, index) => ({
    ...row,
    id: `BOM-${String(index + 1).padStart(2, "0")}`,
  })),
})

const kitResolved = screenAiCheckOf(PROTO_KIT)!

const safetyResolved = screenAiCheckOf(BUILD_SAFETY)!

const testResolved = screenAiCheckOf(TEST_VS_SPEC)!

const kitAround = (bom: JsonObject = bomSaved()): Around => ({
  limits: withStarts({ prototype_budget_cap: 4500, max_build_hours: 50 }),
  records: { [MASTER_BOM]: bom },
})

describe("02F-P6.1 Proto Plan & Kit warnings, notes, checks and privacy", () => {
  const values = prototypeSaved(sampleProtoKit)

  it("warns Costs more than its parts for SRC-02 and Costs less than its parts for SRC-05, and clears SRC-02 at 630", () => {
    const warnings = kitResolved.rule.warnings!.find({
      values,
      around: kitAround(),
    })

    expect(warnings).toEqual([
      {
        kind: KIT_COSTS_MORE,
        place: {
          type: "rowCell",
          field: "kits",
          rowId: "SRC-02",
          column: "cost",
        },
        key: "SRC-02",
        sentence:
          "SRC-02 costs GHS 740. The parts list gives GHS 505 for its parts.",
      },
      {
        kind: KIT_COSTS_LESS,
        place: {
          type: "rowCell",
          field: "kits",
          rowId: "SRC-05",
          column: "cost",
        },
        key: "SRC-05",
        sentence:
          "SRC-05 costs GHS 470. The parts list gives GHS 630 for its parts.",
      },
    ])

    const updated: JsonObject = {
      ...values,
      kits: tableOf(values, "kits").map((row) =>
        row.id === "SRC-02" ? { ...row, cost: 630 } : row
      ),
    }

    const after = kitResolved.rule.warnings!.find({
      values: updated,
      around: kitAround(),
    })

    expect(after.map(({ key }) => key)).toEqual(["SRC-05"])
  })

  it("checks Not the part in the parts list: keeps BOM-09 on SRC-04, drops BOM-14 not in SRC-04, drops refused Why or no BOM ID", () => {
    const otherScreens = {
      [MASTER_BOM]: { tool: masterBom, values: bomSaved() },
    }

    const material = materialOfScreen({
      screen: { tool: protoKit, values },
      otherScreens,
      rule: kitResolved.rule,
      around: kitAround(),
    })!

    const now = snapshotOfScreen({
      screen: { tool: protoKit, values },
      otherScreens,
      rule: kitResolved.rule,
    })

    const run = (suggestions: ScreenAiAnswer["suggestions"]) =>
      checkedScreenSuggestions(
        { suggestions },
        {
          rule: kitResolved.rule,
          kinds: kitResolved.kinds,
          material,
          now,
          findings: [],
          earlier: [],
          warnings: kitResolved.rule.warnings!.find({
            values,
            around: kitAround(),
          }),
        }
      )

    // SRC-04 names BOM-09 (in SRC-04) -> kept.
    const kept = run([
      {
        kind: NOT_PART_IN_PARTS_LIST,
        mode: "note",
        table: "kits",
        row: "SRC-04",
        secondRow: null,
        cells: [{ cell: "name", value: null }],
        why: "BOM-09 is a 1.0 kW motor.",
        quote: "1.5 kW 1-Ph Motor",
      },
    ])

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: NOT_PART_IN_PARTS_LIST,
      rowId: "SRC-04",
      reason: "BOM-09 is a 1.0 kW motor.",
      quote: "1.5 kW 1-Ph Motor",
    })

    // BOM-14 is not in SRC-04 -> dropped.
    expect(
      run([
        {
          kind: NOT_PART_IN_PARTS_LIST,
          mode: "note",
          table: "kits",
          row: "SRC-04",
          secondRow: null,
          cells: [{ cell: "name", value: null }],
          why: "BOM-14 is an enclosure.",
          quote: "1.5 kW 1-Ph Motor",
        },
      ])
    ).toEqual([])

    // No BOM row named -> dropped.
    expect(
      run([
        {
          kind: NOT_PART_IN_PARTS_LIST,
          mode: "note",
          table: "kits",
          row: "SRC-04",
          secondRow: null,
          cells: [{ cell: "name", value: null }],
          why: "The parts list has a 1.0 kW motor.",
          quote: "1.5 kW 1-Ph Motor",
        },
      ])
    ).toEqual([])

    // Refused word ("safely") -> Why refused -> dropped.
    expect(
      run([
        {
          kind: NOT_PART_IN_PARTS_LIST,
          mode: "note",
          table: "kits",
          row: "SRC-04",
          secondRow: null,
          cells: [{ cell: "name", value: null }],
          why: "BOM-09 is a 1.0 kW motor and cannot run safely at 1.5 kW.",
          quote: "1.5 kW 1-Ph Motor",
        },
      ])
    ).toEqual([])
  })

  it("never sends kit status, build steps, owners or BOM files from 02F-P6.1", () => {
    const material = materialOfScreen({
      screen: { tool: protoKit, values },
      otherScreens: {
        [MASTER_BOM]: {
          tool: masterBom,
          values: bomSaved(
            partWithDocument(sampleMasterBom, "file:secret-kit-bom.pdf")
          ),
        },
      },
      rule: kitResolved.rule,
      around: kitAround(),
    })!

    expect(material.text).not.toContain("Kitted")
    expect(material.text).not.toContain("Kit Status")
    expect(material.text).not.toContain("TRV-01")
    expect(material.text).not.toContain("Laser-cut")
    expect(material.text).not.toContain("Owner")
    expect(material.text).not.toContain("secret-kit-bom.pdf")
  })
})

describe("02F-P6.2 Build & Safety warnings, notes, checks, practice and privacy", () => {
  const baseValues = (): JsonObject => ({
    ...prototypeSaved(sampleBuildSafety),
    buildPhotos: samplePartsDrawing,
  })

  it("warns Open deviation for DEV-02 and clears it only after CAD Rev B Sync? is Yes and Status is Closed", () => {
    const values = baseValues()

    const warnings = safetyResolved.rule.warnings!.find({
      values,
      around: kitAround(),
    })

    expect(warnings).toEqual([
      {
        kind: OPEN_DEVIATION,
        place: {
          type: "rowCell",
          field: "deviations",
          rowId: "DEV-02",
          column: "status",
        },
        key: "DEV-02",
        sentence: "DEV-02 is open, and it is Major.",
      },
    ])

    // Closed without CAD sync stays open.
    const closedNotInCad: JsonObject = {
      ...values,
      deviations: tableOf(values, "deviations").map((row) =>
        row.id === "DEV-02" ? { ...row, cadSynced: PENDING, status: CLOSED } : row
      ),
    }

    expect(
      safetyResolved.rule.warnings!.find({
        values: closedNotInCad,
        around: kitAround(),
      })
    ).toHaveLength(1)

    // CAD synced + Closed removes the warning.
    const closedInCad: JsonObject = {
      ...values,
      deviations: tableOf(values, "deviations").map((row) =>
        row.id === "DEV-02" ? { ...row, cadSynced: YES, status: CLOSED } : row
      ),
    }

    expect(
      safetyResolved.rule.warnings!.find({
        values: closedInCad,
        around: kitAround(),
      })
    ).toEqual([])
  })

  it("marks Failed safety check with noAiAdvice, omits it from <warnings>, and ignores fake AI advice", () => {
    const values: JsonObject = {
      ...baseValues(),
      checks: tableOf(baseValues(), "checks").map((row) =>
        row.id === "FIT-02" ? { ...row, result: FAIL } : row
      ),
    }

    const warnings = safetyResolved.rule.warnings!.find({
      values,
      around: kitAround(),
    })

    const fit02 = warnings.find(({ key }) => key === "FIT-02")

    expect(fit02).toEqual({
      kind: FAILED_SAFETY_CHECK,
      place: {
        type: "rowCell",
        field: "checks",
        rowId: "FIT-02",
        column: "result",
      },
      key: "FIT-02",
      sentence: "FIT-02 failed.",
      noAiAdvice: true,
    })

    const material = materialOfScreen({
      screen: { tool: buildSafety, values },
      otherScreens: {
        [MASTER_BOM]: { tool: masterBom, values: bomSaved() },
      },
      rule: safetyResolved.rule,
    })!

    const asked = askedWarnings(warnings, {
      kinds: safetyResolved.kinds,
      material,
      values,
      tool: buildSafety,
    })

    expect(asked.text).not.toContain("[FIT-02]")
    expect(asked.text).toContain("[DEV-02]")

    const stored = checkedWarnings(
      [
        { key: "FIT-02", advice: "Switch it on briefly to test the earth." },
        { key: "DEV-02", advice: "Update BOM-12 CAD before closing DEV-02." },
      ],
      {
        warnings,
        asked,
        refusedWords: safetyResolved.rule.refusedWords,
        values,
        tool: buildSafety,
      }
    )

    const fitStored = stored.find(({ warningKey }) => warningKey === "FIT-02")!
    const devStored = stored.find(({ warningKey }) => warningKey === "DEV-02")!

    expect(fitStored.advice).toBeNull()
    expect(devStored.advice).toBe("Update BOM-12 CAD before closing DEV-02.")

    const shown = reconcileScreenAi({
      resolved: safetyResolved,
      tool: buildSafety,
      values,
      around: kitAround(),
      stored: [
        {
          id: "w-fit",
          entryKind: "warning",
          kind: FAILED_SAFETY_CHECK,
          warningKey: "FIT-02",
          place: fit02!.place,
          sentence: fit02!.sentence,
          advice: "Fake AI advice even if somehow stored",
          held: fitStored.held,
        },
      ],
    })

    expect(shown).toHaveLength(1)
    expect(shown[0]).toMatchObject({
      entryKind: "warning",
      sentence: "FIT-02 failed.",
      advice: "Keep the power off. Repair it and check it again.",
      isAiAdvice: false,
    })
  })

  it("checks Does not meet its target, Looks more serious (including refused word fallback), and drops unknown kinds", () => {
    const values: JsonObject = {
      ...baseValues(),
      checks: tableOf(baseValues(), "checks").map((row) =>
        row.id === "FIT-03"
          ? { ...row, measured: "0.17 mm radial runout", result: PASS }
          : row.id === "FIT-02"
            ? { ...row, result: FAIL }
            : row
      ),
    }

    const otherScreens = {
      [MASTER_BOM]: { tool: masterBom, values: bomSaved() },
    }

    const material = materialOfScreen({
      screen: { tool: buildSafety, values },
      otherScreens,
      rule: safetyResolved.rule,
    })!

    const now = snapshotOfScreen({
      screen: { tool: buildSafety, values },
      otherScreens,
      rule: safetyResolved.rule,
    })

    const run = (suggestions: ScreenAiAnswer["suggestions"]) =>
      checkedScreenSuggestions(
        { suggestions },
        {
          rule: safetyResolved.rule,
          kinds: safetyResolved.kinds,
          material,
          now,
          findings: [],
          earlier: [],
          warnings: safetyResolved.rule.warnings!.find({
            values,
            around: kitAround(),
          }),
        }
      )

    // FIT-03 on Pass -> kept; FIT-02 on Fail -> dropped.
    const targetNotes = run([
      {
        kind: DOES_NOT_MEET_TARGET,
        mode: "note",
        table: "checks",
        row: "FIT-03",
        secondRow: null,
        cells: [{ cell: "measured", value: null }],
        why: "0.17 mm exceeds the <= 0.10 mm target.",
        quote: "0.17 mm radial runout",
      },
      {
        kind: DOES_NOT_MEET_TARGET,
        mode: "note",
        table: "checks",
        row: "FIT-02",
        secondRow: null,
        cells: [{ cell: "measured", value: null }],
        why: "0.04 Ohm does not match.",
        quote: "0.04 Ohm; 2.3 s coast-down",
      },
    ])

    expect(targetNotes).toHaveLength(1)
    expect(targetNotes[0]!.rowId).toBe("FIT-03")

    // It rests on the Pass as well, and is still at the measured cell.
    const [passed] = targetNotes

    expect(passed).toMatchObject({ cellKey: "measured" })
    expect(passed!.held).toMatchObject({ result: PASS })

    const shownWith = (result: string) =>
      reconcileScreenAi({
        resolved: safetyResolved,
        tool: buildSafety,
        values: {
          ...values,
          checks: tableOf(values, "checks").map((each) =>
            each.id === "FIT-03" ? { ...each, result } : each
          ),
        },
        around: kitAround(),
        stored: [
          {
            id: "note",
            entryKind: "note",
            title: "",
            place: {
              type: "rowCell",
              field: "checks",
              rowId: "FIT-03",
              column: "measured",
            },
            why: "",
            quote: "",
            held: passed!.held,
          },
        ],
      }).filter(({ entryKind }) => entryKind === "note")

    expect(shownWith(PASS)).toHaveLength(1)
    expect(shownWith(FAIL)).toEqual([])

    // DEV-05 Minor with refused word "safe" -> note with app's own sentence.
    // DEV-02 Major -> dropped.
    // FIT-02 with unknown kind -> dropped.
    const seriousNotes = run([
      {
        kind: LOOKS_MORE_SERIOUS,
        mode: "note",
        table: "deviations",
        row: "DEV-05",
        secondRow: null,
        cells: [{ cell: "severity", value: null }],
        why: "This is safe, but check it.",
        quote: "strain relief inside IP54 enclosure",
      },
      {
        kind: LOOKS_MORE_SERIOUS,
        mode: "note",
        table: "deviations",
        row: "DEV-02",
        secondRow: null,
        cells: [{ cell: "severity", value: null }],
        why: "Touches the guard mount.",
        quote: "Opened 3rd mount slot",
      },
      {
        kind: "not_a_real_kind",
        mode: "note",
        table: "checks",
        row: "FIT-02",
        secondRow: null,
        cells: [{ cell: "measured", value: null }],
        why: "Unknown kind.",
        quote: "0.04 Ohm",
      },
    ])

    expect(seriousNotes).toHaveLength(1)
    expect(seriousNotes[0]).toMatchObject({
      kind: LOOKS_MORE_SERIOUS,
      rowId: "DEV-05",
      reason: kinds02F[LOOKS_MORE_SERIOUS].fallback,
      quote: "strain relief inside IP54 enclosure",
    })
  })

  it("hides FIT-03 note immediately when typing 0.07 mm radial runout", () => {
    const withBadRunout: JsonObject = {
      ...baseValues(),
      checks: tableOf(baseValues(), "checks").map((row) =>
        row.id === "FIT-03"
          ? { ...row, measured: "0.17 mm radial runout" }
          : row
      ),
    }

    const stored = [
      {
        id: "n-fit-03",
        entryKind: "note" as const,
        title: "Does not meet its target",
        place: {
          type: "rowCell" as const,
          field: "checks",
          rowId: "FIT-03",
          column: "measured",
        },
        why: "0.17 mm exceeds <= 0.10 mm.",
        quote: "0.17 mm radial runout",
        held: { measured: "0.17 mm radial runout" },
      },
    ]

    expect(
      reconcileScreenAi({
        resolved: safetyResolved,
        tool: buildSafety,
        values: withBadRunout,
        around: kitAround(),
        stored,
      })
    ).toHaveLength(1)

    const fixed: JsonObject = {
      ...withBadRunout,
      checks: tableOf(withBadRunout, "checks").map((row) =>
        row.id === "FIT-03"
          ? { ...row, measured: "0.07 mm radial runout" }
          : row
      ),
    }

    expect(
      reconcileScreenAi({
        resolved: safetyResolved,
        tool: buildSafety,
        values: fixed,
        around: kitAround(),
        stored,
      })
    ).toEqual([])
  })

  it("practice helper gives one Looks more serious note for each Minor deviation containing 'guard'", async () => {
    const values: JsonObject = {
      ...baseValues(),
      deviations: tableOf(baseValues(), "deviations").map((row) =>
        row.id === "DEV-01"
          ? {
              ...row,
              severity: MINOR,
              observation: "Trimmed belt guard lip by 2 mm for clearance",
            }
          : row.id === "DEV-02"
            ? {
                ...row,
                observation: "Opened 3rd guard mount slot +1.5 mm",
              }
            : row
      ),
    }

    const otherScreens = {
      [MASTER_BOM]: { tool: masterBom, values: bomSaved() },
    }

    const material = materialOfScreen({
      screen: { tool: buildSafety, values },
      otherScreens,
      rule: safetyResolved.rule,
    })!

    const { answer } = await practiceHelper.ask({
      instructions: "",
      text: material.text,
      schema: warningCheckSchema,
      practice: () => ({
        suggestions: safetyResolved.rule.practice!(material.sent),
        advice: [],
      }),
    })

    const checked = checkedScreenSuggestions(answer, {
      rule: safetyResolved.rule,
      kinds: safetyResolved.kinds,
      material,
      now: snapshotOfScreen({
        screen: { tool: buildSafety, values },
        otherScreens,
        rule: safetyResolved.rule,
      }),
      findings: [],
      earlier: [],
      warnings: safetyResolved.rule.warnings!.find({
        values,
        around: kitAround(),
      }),
    })

    expect(checked).toHaveLength(1)
    expect(checked[0]).toMatchObject({
      kind: LOOKS_MORE_SERIOUS,
      rowId: "DEV-01",
      quote: "Trimmed belt guard lip by 2 mm for clearance",
    })
  })

  it("never sends Owner or buildPhotos from 02F-P6.2", () => {
    const material = materialOfScreen({
      screen: { tool: buildSafety, values: baseValues() },
      otherScreens: {
        [MASTER_BOM]: { tool: masterBom, values: bomSaved() },
      },
      rule: safetyResolved.rule,
    })!

    expect(material.text).not.toContain("Owner")
    expect(material.text).not.toContain("buildPhotos")
    expect(material.text).not.toContain("00000000-0000-4000-8000")
  })
})

describe("02F-P6.3 Test vs Spec & ECO warnings, notes, checks and privacy", () => {
  const safetyValues = prototypeSaved(sampleBuildSafetyPassed)

  const testValues = (payload: JsonObject = sampleTestsOfSheet): JsonObject => ({
    ...prototypeSaved(payload),
    specifications: tableOf(sampleTestedSpec, "specifications"),
    testPhotos: samplePartsDrawing,
  })

  const testAround = (): Around => ({
    limits: withStarts({ prototype_budget_cap: 4500, max_build_hours: 50 }),
    records: {
      [BUILD_SAFETY]: safetyValues,
      [TEST_VS_SPEC]: {
        specifications: tableOf(sampleTestedSpec, "specifications"),
      },
    },
  })

  it("warns Failed test (AI advice for Performance, own power-off advice with noAiAdvice for Safety) and Open change order", () => {
    const values = testValues(
      {
        ...sampleTests({ "TST-04": FAIL, "TST-06": FAIL }),
        changeOrders: tableOf(sampleTestsOfSheet, "changeOrders"),
      }
    )

    const warnings = testResolved.rule.warnings!.find({
      values,
      around: testAround(),
    })

    const tst04 = warnings.find(({ key }) => key === "TST-04")
    const tst06 = warnings.find(({ key }) => key === "TST-06")
    const eco01 = warnings.find(({ key }) => key === "ECO-P6-01")

    expect(tst04).toEqual({
      kind: FAILED_TEST,
      place: {
        type: "rowCell",
        field: "tests",
        rowId: "TST-04",
        column: "measured",
      },
      key: "TST-04",
      sentence: "TST-04 failed: 3.4 s, and the target is at most 3 s.",
      noAiAdvice: true,
      advice: SAFETY_TEST_ADVICE,
    })

    expect(tst06).toEqual({
      kind: FAILED_TEST,
      place: {
        type: "rowCell",
        field: "tests",
        rowId: "TST-06",
        column: "measured",
      },
      key: "TST-06",
      sentence:
        "TST-06 failed: 4 drops/min, and the target is at most 0 drops/min.",
    })

    expect(eco01).toEqual({
      kind: OPEN_CHANGE_ORDER,
      place: {
        type: "rowCell",
        field: "changeOrders",
        rowId: "ECO-P6-01",
        column: "status",
      },
      key: "ECO-P6-01",
      sentence: "ECO-P6-01 is open.",
    })

    const material = materialOfScreen({
      screen: { tool: testVsSpec, values },
      otherScreens: {
        [BUILD_SAFETY]: { tool: buildSafety, values: safetyValues },
      },
      rule: testResolved.rule,
      around: testAround(),
    })!

    const asked = askedWarnings(warnings, {
      kinds: testResolved.kinds,
      material,
      values,
      tool: testVsSpec,
    })

    // TST-04 (Safety) is omitted from <warnings>; TST-06 (Performance) and ECO-P6-01 are asked.
    expect(asked.text).not.toContain("[TST-04]")
    expect(asked.text).toContain("[TST-06]")
    expect(asked.text).toContain("[ECO-P6-01]")

    const stored = checkedWarnings(
      [
        { key: "TST-04", advice: "Fake AI advice for safety test." },
        {
          key: "TST-06",
          advice:
            "Look where the water comes out of the lower chute before you add a seal.",
        },
        {
          key: "ECO-P6-01",
          advice: "This is safe to close after re-testing.",
        },
      ],
      {
        warnings,
        asked,
        refusedWords: testResolved.rule.refusedWords,
        values,
        tool: testVsSpec,
      }
    )

    expect(stored.find(({ warningKey }) => warningKey === "TST-04")!.advice).toBeNull()
    expect(stored.find(({ warningKey }) => warningKey === "TST-06")!.advice).toBe(
      "Look where the water comes out of the lower chute before you add a seal."
    )
    // Refused word "safe" in ECO-P6-01 advice -> falls back to app advice.
    expect(
      stored.find(({ warningKey }) => warningKey === "ECO-P6-01")!.advice
    ).toBeNull()
  })

  it("checks Does not fix the cause: keeps an ECO linked to a test, drops one linked only to a deviation", () => {
    const values = testValues({
      ...sampleTestsOfSheet,
      changeOrders: tableOf(sampleTestsOfSheet, "changeOrders").map((row, i) =>
        i === 0 ? { ...row, change: "Paint the frame again" } : row
      ),
    })

    const otherScreens = {
      [BUILD_SAFETY]: { tool: buildSafety, values: safetyValues },
    }

    const material = materialOfScreen({
      screen: { tool: testVsSpec, values },
      otherScreens,
      rule: testResolved.rule,
      around: testAround(),
    })!

    const now = snapshotOfScreen({
      screen: { tool: testVsSpec, values },
      otherScreens,
      rule: testResolved.rule,
    })

    const kept = checkedScreenSuggestions(
      {
        suggestions: [
          {
            kind: DOES_NOT_FIX_CAUSE,
            mode: "note",
            table: "changeOrders",
            row: "ECO-P6-01",
            secondRow: null,
            cells: [{ cell: "change", value: null }],
            why: "TST-06 failed for leaking water, not paint.",
            quote: "Paint the frame again",
          },
          // ECO-P6-02 links DEV-02 (no test) -> dropped.
          {
            kind: DOES_NOT_FIX_CAUSE,
            mode: "note",
            table: "changeOrders",
            row: "ECO-P6-02",
            secondRow: null,
            cells: [{ cell: "change", value: null }],
            why: "Does not deal with any test.",
            quote: "belt guard slot",
          },
        ],
      },
      {
        rule: testResolved.rule,
        kinds: testResolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
        warnings: testResolved.rule.warnings!.find({
          values,
          around: testAround(),
        }),
      }
    )

    expect(kept).toHaveLength(1)
    expect(kept[0]!.rowId).toBe("ECO-P6-01")
  })

  it("never sends Owner or testPhotos from 02F-P6.3 or Owner from 02F-P6.2 context", () => {
    const material = materialOfScreen({
      screen: { tool: testVsSpec, values: testValues() },
      otherScreens: {
        [BUILD_SAFETY]: { tool: buildSafety, values: safetyValues },
      },
      rule: testResolved.rule,
      around: testAround(),
    })!

    expect(material.text).not.toContain("Owner")
    expect(material.text).not.toContain("testPhotos")
    expect(material.text).not.toContain("00000000-0000-4000-8000")
    expect(material.text).toContain("TST-06")
    expect(material.text).toContain("At most 0 drops/min")
    expect(material.text).toContain("DEV-01")
    expect(material.text).toContain("FIT-01")
  })
})
