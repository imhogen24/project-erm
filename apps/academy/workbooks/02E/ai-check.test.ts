import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import {
  ASSY_TREE,
  DEFINITIVE_SPEC,
  EDDMS_QA,
  FEA_RESULTS,
  MASTER_BOM,
} from "@/lib/tool-id"
import { drawingQaSaved, sampleDrawingQa } from "@/samples/drawings"
import {
  partWithDocument,
  sampleHotspots,
  sampleMasterBom,
  samplePartsDrawing,
} from "@/samples/parts"
import { sampleDefinitiveSpecSettled } from "@/scripts/db/seed-layout-rest"
import { checkedScreenSuggestions } from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { askedWarnings, checkedWarnings } from "@/server/ai-check/warnings"
import { withStarts } from "@/server/limits/read-limits"
import { definitiveSpec } from "@/workbooks/02C/definitive-spec"
import { feaResults } from "@/workbooks/02D/fea-results"

import {
  CHANGE_NOT_IN_PART,
  DOES_NOT_MATCH_PARTS_LIST,
  kinds02E,
  OPEN_REDLINE,
  OVER_BUDGET,
  PASSED_ASKS_CHANGE,
  PRICE_HAS_MOVED,
  TOO_HEAVY,
} from "./ai-check"
import { CLOSED, FAIL, PASS, PENDING_FIX } from "./drawing-tables"
import { eddmsQa } from "./eddms-qa"
import { masterBom } from "./master-bom"

const bomSaved = (payload: JsonObject = sampleMasterBom): JsonObject => ({
  ...payload,
  hotspots: sampleHotspots,
  parts: tableOf(payload, "parts").map((row, index) => ({
    ...row,
    id: `BOM-${String(index + 1).padStart(2, "0")}`,
  })),
})

const definitiveSaved: JsonObject = {
  parts: tableOf(sampleDefinitiveSpecSettled, "parts").map((row, index) => ({
    ...row,
    id: `PRT-${String(index + 1).padStart(2, "0")}`,
  })),
}

const feaSaved: JsonObject = {
  hotspots: sampleHotspots,
}

const baseAround = (limits?: {
  budget_cap?: number | null
  max_dry_mass?: number | null
}): Around => ({
  limits: withStarts({
    budget_cap: 4200,
    max_dry_mass: 65,
    ...limits,
  }),
  records: { [MASTER_BOM]: { hotspots: sampleHotspots } },
})

const bomResolved = screenAiCheckOf(MASTER_BOM)!

const qaResolved = screenAiCheckOf(EDDMS_QA)!

describe("02E screen registration", () => {
  it("registers Master BOM and EDDMS 7-Gate & QA, and never Assy Tree", () => {
    expect(screenAiCheckOf(MASTER_BOM)).toBeDefined()
    expect(screenAiCheckOf(EDDMS_QA)).toBeDefined()
    expect(screenAiCheckOf(ASSY_TREE)).toBeUndefined()
  })
})

describe("02E-P6.1 Master BOM warnings, notes, checks and privacy", () => {
  const runBomSuggestions = (
    values: JsonObject,
    suggestions: ScreenAiAnswer["suggestions"],
    around: Around = baseAround()
  ) => {
    const otherScreens = {
      [DEFINITIVE_SPEC]: { tool: definitiveSpec, values: definitiveSaved },
      [FEA_RESULTS]: { tool: feaResults, values: feaSaved },
    }

    const material = materialOfScreen({
      screen: { tool: masterBom, values },
      otherScreens,
      rule: bomResolved.rule,
      around,
    })!

    const now = snapshotOfScreen({
      screen: { tool: masterBom, values },
      otherScreens,
      rule: bomResolved.rule,
    })

    const warnings = bomResolved.rule.warnings!.find({ values, around })

    return checkedScreenSuggestions(
      { suggestions },
      {
        rule: bomResolved.rule,
        kinds: bomResolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
        warnings,
      }
    )
  }

  it("warns Over budget and Too heavy in the words of G-5.2 and G-5.3, on the table", () => {
    const values = bomSaved()

    expect(
      bomResolved.rule.warnings!.find({ values, around: baseAround() })
    ).toEqual([])

    const over = bomResolved.rule.warnings!.find({
      values,
      around: baseAround({ budget_cap: 4000, max_dry_mass: 50 }),
    })

    expect(over).toMatchObject([
      {
        kind: OVER_BUDGET,
        place: { type: "table", field: "parts" },
        key: "budget",
        sentence: "The parts cost GHS 4,125, GHS 125 over the budget cap.",
      },
      {
        kind: TOO_HEAVY,
        place: { type: "table", field: "parts" },
        key: "mass",
        sentence:
          "The parts weigh 57.6 kg, 7.6 kg over the maximum dry mass.",
      },
    ])

    // Unset limits give no warning.
    expect(
      bomResolved.rule.warnings!.find({
        values,
        around: baseAround({ budget_cap: null, max_dry_mass: null }),
      })
    ).toEqual([])
  })

  it("checks Price has moved: keeps BOM-11 vs PRT-06 (1.79x), drops BOM-09 vs PRT-05 (1.14x), drops refused Why, 0 or 2 parts", () => {
    const values = bomSaved()

    const kept = runBomSuggestions(values, [
      {
        kind: PRICE_HAS_MOVED,
        // Even if the AI tries "change", noteOnly makes it a note without values.
        mode: "change",
        table: "parts",
        row: "BOM-11",
        secondRow: null,
        cells: [{ cell: "unitCost", value: "260" }],
        why: "PRT-06 was GHS 260.",
        quote: "V-Belt & Pulley Transmission Set",
      },
    ])

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: PRICE_HAS_MOVED,
      mode: "note",
      tableKey: "parts",
      rowId: "BOM-11",
      cells: {},
      reason: "PRT-06 was GHS 260.",
      quote: "V-Belt & Pulley Transmission Set",
    })

    // BOM-09 (760) vs PRT-05 (870): 870 / 760 = 1.14 < 1.5 -> dropped.
    expect(
      runBomSuggestions(values, [
        {
          kind: PRICE_HAS_MOVED,
          mode: "note",
          table: "parts",
          row: "BOM-09",
          secondRow: null,
          cells: [{ cell: "unitCost", value: null }],
          why: "PRT-05 was GHS 870.",
          quote: "Electric Motor (1.0 kW, 1400 rpm, 1-ph)",
        },
      ])
    ).toEqual([])

    // Refused word ("safe") in Why -> Why refused -> Price has moved dropped.
    expect(
      runBomSuggestions(values, [
        {
          kind: PRICE_HAS_MOVED,
          mode: "note",
          table: "parts",
          row: "BOM-11",
          secondRow: null,
          cells: [{ cell: "unitCost", value: null }],
          why: "PRT-06 was GHS 260, which is safe to double-check.",
          quote: "V-Belt & Pulley Transmission Set",
        },
      ])
    ).toEqual([])

    // Names no Definitive Spec part -> dropped.
    expect(
      runBomSuggestions(values, [
        {
          kind: PRICE_HAS_MOVED,
          mode: "note",
          table: "parts",
          row: "BOM-11",
          secondRow: null,
          cells: [{ cell: "unitCost", value: null }],
          why: "The Definitive Spec had GHS 260.",
          quote: "V-Belt & Pulley Transmission Set",
        },
      ])
    ).toEqual([])

    // Names two Definitive Spec parts -> dropped.
    expect(
      runBomSuggestions(values, [
        {
          kind: PRICE_HAS_MOVED,
          mode: "note",
          table: "parts",
          row: "BOM-11",
          secondRow: null,
          cells: [{ cell: "unitCost", value: null }],
          why: "PRT-06 was GHS 260 and PRT-05 was GHS 870.",
          quote: "V-Belt & Pulley Transmission Set",
        },
      ])
    ).toEqual([])
  })

  it("checks Change not in the part: keeps a part named in changes, drops one no change names", () => {
    const oldGuardBom = bomSaved({
      ...sampleMasterBom,
      parts: tableOf(sampleMasterBom, "parts").map((row, index) =>
        index === 11
          ? { ...row, name: "1.5 mm SS304 Belt & Drum Guard (OPT-03)" }
          : row
      ),
    })

    const kept = runBomSuggestions(oldGuardBom, [
      {
        kind: CHANGE_NOT_IN_PART,
        mode: "note",
        table: "parts",
        row: "BOM-12",
        secondRow: null,
        cells: [{ cell: "name", value: null }],
        why: "OPT-03 makes this guard 2.0 mm thick.",
        quote: "1.5 mm SS304",
      },
    ])

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: CHANGE_NOT_IN_PART,
      rowId: "BOM-12",
      reason: "OPT-03 makes this guard 2.0 mm thick.",
      quote: "1.5 mm SS304",
    })

    // BOM-01 is not named in changes -> dropped.
    expect(
      runBomSuggestions(oldGuardBom, [
        {
          kind: CHANGE_NOT_IN_PART,
          mode: "note",
          table: "parts",
          row: "BOM-01",
          secondRow: null,
          cells: [{ cell: "name", value: null }],
          why: "OPT-03 makes this guard 2.0 mm thick.",
          quote: "Base Frame Weldment",
        },
      ])
    ).toEqual([])
  })

  it("refuses safe, safely and harmless in advice and sends no file, owner, person or project name", () => {
    const values = bomSaved(
      partWithDocument(sampleMasterBom, "file:secret-quote-12345.pdf")
    )

    const around = baseAround({ budget_cap: 4000 })

    const material = materialOfScreen({
      screen: { tool: masterBom, values },
      otherScreens: {
        [DEFINITIVE_SPEC]: { tool: definitiveSpec, values: definitiveSaved },
        [FEA_RESULTS]: { tool: feaResults, values: feaSaved },
      },
      rule: bomResolved.rule,
      around,
    })!

    expect(material.text).not.toContain("secret-quote-12345")
    expect(material.text).not.toContain("Quote or Data Sheet")
    expect(material.text).not.toContain("DE, AN")
    expect(material.text).not.toContain("Kwabena")
    expect(material.text).not.toContain("Workshop Studio")

    const warnings = bomResolved.rule.warnings!.find({ values, around })

    const asked = askedWarnings(warnings, {
      kinds: bomResolved.kinds,
      material,
      values,
      tool: masterBom,
    })

    for (const badWord of ["safe", "safely", "harmless"]) {
      const answer: WarningAdvice[] = [
        {
          key: "budget",
          advice: `Cut BOM-09 cost so the design stays ${badWord}.`,
        },
      ]

      const checked = checkedWarnings(answer, {
        warnings,
        asked,
        refusedWords: bomResolved.rule.refusedWords,
        values,
        tool: masterBom,
      })

      expect(checked[0]!.advice).toBeNull()
    }
  })
})

describe("02E-P6.3 EDDMS 7-Gate & QA warnings, notes, checks and privacy", () => {
  const qaValues = (overrides?: {
    dwg4Title?: string
    qa2Finding?: string
    qa2Result?: string
  }) => {
    const base = drawingQaSaved(sampleDrawingQa, samplePartsDrawing)

    return {
      ...base,
      drawings: tableOf(base, "drawings").map((row) =>
        row.id === "DWG-04" && overrides?.dwg4Title !== undefined
          ? { ...row, title: overrides.dwg4Title, file: "file:secret-dwg.pdf" }
          : row
      ),
      redlines: tableOf(base, "redlines").map((row) =>
        row.id === "QA-02"
          ? {
              ...row,
              ...(overrides?.qa2Finding !== undefined && {
                finding: overrides.qa2Finding,
              }),
              ...(overrides?.qa2Result !== undefined && {
                result: overrides.qa2Result,
              }),
            }
          : row
      ),
    }
  }

  const runQaSuggestions = (
    values: JsonObject,
    suggestions: ScreenAiAnswer["suggestions"]
  ) => {
    const otherScreens = {
      [MASTER_BOM]: { tool: masterBom, values: bomSaved() },
    }

    const material = materialOfScreen({
      screen: { tool: eddmsQa, values },
      otherScreens,
      rule: qaResolved.rule,
      around: baseAround(),
    })!

    const now = snapshotOfScreen({
      screen: { tool: eddmsQa, values },
      otherScreens,
      rule: qaResolved.rule,
    })

    const warnings = qaResolved.rule.warnings!.find({
      values,
      around: baseAround(),
    })

    return checkedScreenSuggestions(
      { suggestions },
      {
        rule: qaResolved.rule,
        kinds: qaResolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
        warnings,
      }
    )
  }

  it("warns Open redline for a complete check on Pending Fix and not for Closed or incomplete rows", () => {
    const values = qaValues()

    const warnings = qaResolved.rule.warnings!.find({
      values,
      around: baseAround(),
    })

    expect(warnings).toEqual([
      {
        kind: OPEN_REDLINE,
        place: {
          type: "rowCell",
          field: "redlines",
          rowId: "QA-05",
          column: "status",
        },
        key: "QA-05",
        sentence: "QA-05 is not closed.",
      },
    ])

    // Incomplete Pending Fix row gets no warning.
    const incomplete: JsonObject = {
      ...values,
      redlines: tableOf(values, "redlines").map((row) =>
        row.id === "QA-05" ? { ...row, action: "" } : row
      ),
    }

    expect(
      qaResolved.rule.warnings!.find({
        values: incomplete,
        around: baseAround(),
      })
    ).toEqual([])

    // Closed QA-05 gives no warning.
    const closed: JsonObject = {
      ...values,
      redlines: tableOf(values, "redlines").map((row) =>
        row.id === "QA-05" ? { ...row, result: PASS, status: CLOSED } : row
      ),
    }

    expect(
      qaResolved.rule.warnings!.find({ values: closed, around: baseAround() })
    ).toEqual([])
  })

  it("checks Does not match the parts list and Passed, but asks for a change", () => {
    const values = qaValues({
      dwg4Title: "IGA-CP-PLR-001/002 Peeling Drum & Ø30 g6 Shaft",
      qa2Finding: "Keyway fillet must still be changed to R1.5",
    })

    // Valid Does not match the parts list naming BOM-04.
    const keptMismatch = runQaSuggestions(values, [
      {
        kind: DOES_NOT_MATCH_PARTS_LIST,
        mode: "note",
        table: "drawings",
        row: "DWG-04",
        secondRow: null,
        cells: [{ cell: "title", value: null }],
        why: "BOM-04 is a Ø25 shaft.",
        quote: "Ø30 g6 Shaft",
      },
    ])

    expect(keptMismatch).toHaveLength(1)
    expect(keptMismatch[0]).toMatchObject({
      kind: DOES_NOT_MATCH_PARTS_LIST,
      rowId: "DWG-04",
      reason: "BOM-04 is a Ø25 shaft.",
    })

    // Drops when Why names no BOM row.
    expect(
      runQaSuggestions(values, [
        {
          kind: DOES_NOT_MATCH_PARTS_LIST,
          mode: "note",
          table: "drawings",
          row: "DWG-04",
          secondRow: null,
          cells: [{ cell: "title", value: null }],
          why: "The parts list has a Ø25 shaft.",
          quote: "Ø30 g6 Shaft",
        },
      ])
    ).toEqual([])

    // Drops when Why was refused (harmless).
    expect(
      runQaSuggestions(values, [
        {
          kind: DOES_NOT_MATCH_PARTS_LIST,
          mode: "note",
          table: "drawings",
          row: "DWG-04",
          secondRow: null,
          cells: [{ cell: "title", value: null }],
          why: "BOM-04 is a Ø25 shaft, not harmless.",
          quote: "Ø30 g6 Shaft",
        },
      ])
    ).toEqual([])

    // Passed, but asks for a change: kept on Pass (QA-02), dropped on Fail (QA-05).
    const keptPassed = runQaSuggestions(values, [
      {
        kind: PASSED_ASKS_CHANGE,
        mode: "note",
        table: "redlines",
        row: "QA-02",
        secondRow: null,
        cells: [{ cell: "finding", value: null }],
        why: "QA-02 is marked Pass even though the fillet must still be changed.",
        quote: "must still be changed",
      },
      {
        kind: PASSED_ASKS_CHANGE,
        mode: "note",
        table: "redlines",
        row: "QA-05",
        secondRow: null,
        cells: [{ cell: "finding", value: null }],
        why: "Update flat-pattern callout.",
        quote: "Update flat-pattern callout",
      },
    ])

    expect(keptPassed).toHaveLength(1)
    expect(keptPassed[0]!.rowId).toBe("QA-02")

    // It rests on the Pass as well, and is still at the finding cell.
    const [passed] = keptPassed

    expect(passed).toMatchObject({ cellKey: "finding" })
    expect(passed!.held).toMatchObject({ result: PASS })

    const shownWith = (result: string) =>
      reconcileScreenAi({
        resolved: qaResolved,
        tool: eddmsQa,
        values: {
          ...values,
          redlines: tableOf(values, "redlines").map((each) =>
            each.id === "QA-02" ? { ...each, result } : each
          ),
        },
        around: baseAround(),
        stored: [
          {
            id: "note",
            entryKind: "note",
            title: "",
            place: {
              type: "rowCell",
              field: "redlines",
              rowId: "QA-02",
              column: "finding",
            },
            why: "",
            quote: "",
            held: passed!.held,
          },
        ],
      }).filter(({ entryKind }) => entryKind === "note")

    expect(shownWith(PASS)).toHaveLength(1)
    expect(shownWith(FAIL)).toEqual([])

    // Refused word in Passed, but asks for a change falls back to kind's own sentence.
    const fallbackNote = runQaSuggestions(values, [
      {
        kind: PASSED_ASKS_CHANGE,
        mode: "note",
        table: "redlines",
        row: "QA-02",
        secondRow: null,
        cells: [{ cell: "finding", value: null }],
        why: "This is not safe until the fillet is changed.",
        quote: "must still be changed",
      },
    ])

    expect(fallbackNote).toHaveLength(1)
    expect(fallbackNote[0]!.reason).toBe(kinds02E[PASSED_ASKS_CHANGE].fallback)
  })

  it("never sends Owner, drawing files, or generalAssembly canvas from 02E-P6.3", () => {
    const values = qaValues({
      dwg4Title: "IGA-CP-PLR-001/002 Peeling Drum & Ø30 g6 Shaft",
    })

    const material = materialOfScreen({
      screen: { tool: eddmsQa, values },
      otherScreens: {
        [MASTER_BOM]: {
          tool: masterBom,
          values: bomSaved(
            partWithDocument(sampleMasterBom, "file:secret-bom-doc.pdf")
          ),
        },
      },
      rule: qaResolved.rule,
      around: baseAround(),
    })!

    expect(material.text).not.toContain("Owner")
    expect(material.text).not.toContain("secret-dwg.pdf")
    expect(material.text).not.toContain("secret-bom-doc.pdf")
    expect(material.text).not.toContain("generalAssembly")
    expect(material.text).not.toContain("00000000-0000-4000-8000")
    expect(material.text).toContain("DWG-04")
    expect(material.text).toContain("QA-05")
    expect(material.text).toContain(PENDING_FIX)
  })

  it("hides a note when its cell changes or its row is removed", () => {
    const values = qaValues({
      dwg4Title: "IGA-CP-PLR-001/002 Peeling Drum & Ø30 g6 Shaft",
    })

    const stored = [
      {
        id: "note-1",
        entryKind: "note" as const,
        title: "Does not match the parts list",
        place: {
          type: "rowCell" as const,
          field: "drawings",
          rowId: "DWG-04",
          column: "title",
        },
        why: "BOM-04 is a Ø25 shaft.",
        quote: "Ø30 g6 Shaft",
        held: { title: "IGA-CP-PLR-001/002 Peeling Drum & Ø30 g6 Shaft" },
      },
    ]

    expect(
      reconcileScreenAi({
        resolved: qaResolved,
        tool: eddmsQa,
        values,
        around: baseAround(),
        stored,
      })
    ).toHaveLength(1)

    const fixed = qaValues({
      dwg4Title: "IGA-CP-PLR-001/002 Peeling Drum & Ø25 g6 Shaft",
    })

    expect(
      reconcileScreenAi({
        resolved: qaResolved,
        tool: eddmsQa,
        values: fixed,
        around: baseAround(),
        stored,
      })
    ).toEqual([])

    const removed: JsonObject = {
      ...values,
      drawings: tableOf(values, "drawings").filter(({ id }) => id !== "DWG-04"),
    }

    expect(
      reconcileScreenAi({
        resolved: qaResolved,
        tool: eddmsQa,
        values: removed,
        around: baseAround(),
        stored,
      })
    ).toEqual([])
  })
})
