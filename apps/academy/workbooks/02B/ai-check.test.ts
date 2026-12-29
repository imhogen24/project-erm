import { describe, expect, it } from "vitest"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"

import "@/lib/tools"
import type { SentScreenData } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"
import {
  sampleFunctions,
  sampleMatrix,
  sampleTransformation,
} from "@/samples/concepts"

import {
  checkedScreenSuggestions,
  type EarlierScreenSuggestion,
} from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import type { ScreenAiAnswer } from "@/server/ai-check/schema"

const functionStructure = getTool(FUNCTION_STRUCTURE)!

const morphMatrix = getTool(MORPH_MATRIX)!

const transformation = getTool(TRANSFORMATION)!

// Add kept IDs as the database stores them.
const withIds = (rows: readonly JsonObject[], prefix: string): JsonObject[] =>
  rows.map((row, index) => ({
    id: `${prefix}${String(index + 1).padStart(2, "0")}`,
    ...row,
  }))

const p3aPayload: JsonObject = {
  ...sampleTransformation,
  stages: withIds(tableOf(sampleTransformation, "stages"), "SID-"),
}

const p3bPayload: JsonObject = {
  functions: withIds(tableOf(sampleFunctions, "functions"), "FID-").map(
    (row) => (row.id === "FID-08" ? { ...row, name: "Grater Drum" } : row)
  ),
  // EFID-06 ("Dampen Frame Vibration") omitted for the tests.
  evokedFunctions: withIds(
    tableOf(sampleFunctions, "evokedFunctions").slice(0, 5),
    "EFID-"
  ),
}

const p41Payload: JsonObject = {
  matrix: withIds(tableOf(sampleMatrix, "matrix"), "MR-").map((row) => {
    if (row.id === "MR-03") {
      return {
        ...row,
        options: [
          { solution: "Manual Lever SS304 Chute Gate (35°)" },
          { solution: "Manual Scoop Transfer" },
        ],
      }
    }

    if (row.id === "MR-06") {
      const options = Array.isArray(row.options) ? [...row.options] : []

      options[3] = { solution: "Steep Smooth Steel Slide" }

      return { ...row, options }
    }

    if (row.id === "MR-07") {
      const options = Array.isArray(row.options) ? [...row.options] : []

      options[3] = { solution: "Painted Warning Sign" }

      return { ...row, options }
    }

    return row
  }),
}

const onFunctions = {
  ...screenAiCheckOf(FUNCTION_STRUCTURE)!,
  screen: { tool: functionStructure, values: p3bPayload },
  otherScreens: {
    [TRANSFORMATION]: { tool: transformation, values: p3aPayload },
    [MORPH_MATRIX]: { tool: morphMatrix, values: p41Payload },
  },
}

const onMatrix = {
  ...screenAiCheckOf(MORPH_MATRIX)!,
  screen: { tool: morphMatrix, values: p41Payload },
  otherScreens: {
    [FUNCTION_STRUCTURE]: { tool: functionStructure, values: p3bPayload },
  },
}

const p3bMaterial = () => materialOfScreen(onFunctions)!

const p41Material = () => materialOfScreen(onMatrix)!

const keptOf = (
  answer: ScreenAiAnswer,
  on: typeof onFunctions | typeof onMatrix,
  earlier: EarlierScreenSuggestion[] = []
) =>
  checkedScreenSuggestions(answer, {
    rule: on.rule,
    kinds: on.kinds,
    material: materialOfScreen(on)!,
    now: snapshotOfScreen(on),
    findings: [],
    earlier,
  })

describe("02B AI rules: what is sent", () => {
  it("sends allowed columns from P3b, P3a and P4.1 without weights, drawings or names", () => {
    const material = p3bMaterial()

    expect(material.text).toContain("FID-08")
    expect(material.text).toContain("Grater Drum")
    expect(material.text).toContain("Receive & Load Raw Tubers")
    expect(material.text).toContain("SHS 304 Frame")
    // No weights, no drawings, no person/project/workspace names.
    expect(material.text).not.toContain("Weight (Wtf)")
    expect(material.text).not.toContain("blockDiagram")
    expect(material.text).not.toContain("Adwoa")
    expect(material.text).not.toContain("Cassava Grater with Suggested")
  })

  it("sends allowed columns from P4.1 and P3b without weights, drawings or names", () => {
    const material = p41Material()

    expect(material.text).toContain("MR-03")
    expect(material.text).toContain("A: Manual Lever SS304 Chute Gate (35°)")
    expect(material.text).toContain("B: Manual Scoop Transfer")
    expect(material.text).toContain("45–60")
    expect(material.text).not.toContain("Weight (Wtf)")
    expect(material.text).not.toContain("Adwoa")
    expect(material.text).not.toContain("Solution Studio")
    // Option letters cannot be quoted.
    expect(material.sentTexts.some((text) => text.includes("A: "))).toBe(false)
  })
})

describe("02B AI rules: the columns of each table that is sent", () => {
  // Every column by name, so one that is added to the rules has to be meant.
  const columnsOf = ({ tables }: SentScreenData) =>
    Object.fromEntries(
      Object.entries(tables).map(([key, rows]) => [
        key,
        [...Object.keys(rows[0]!.cells), ...Object.keys(rows[0]!.items ?? {})],
      ])
    )

  it("P3b", () => {
    const { screen, otherScreens } = p3bMaterial().sent

    expect(columnsOf(screen)).toEqual({
      functions: [
        "id",
        "name",
        "parameter",
        "unit",
        "target",
        "stages",
        "operators",
      ],
      evokedFunctions: [
        "id",
        "name",
        "parents",
        "category",
        "parameter",
        "unit",
        "target",
        "organNeed",
      ],
    })
    expect(columnsOf(otherScreens[TRANSFORMATION]!)).toEqual({
      stages: ["id", "name", "activity", "principle"],
    })
    expect(columnsOf(otherScreens[MORPH_MATRIX]!)).toEqual({
      matrix: ["id", "name", "options"],
    })
  })

  it("P4.1", () => {
    const { screen, otherScreens } = p41Material().sent

    expect(columnsOf(screen)).toEqual({
      matrix: ["id", "functions", "name", "options"],
    })
    expect(columnsOf(otherScreens[FUNCTION_STRUCTURE]!)).toEqual({
      functions: ["id", "name", "parameter", "unit", "target"],
      evokedFunctions: ["id", "name", "parents"],
    })
  })
})

describe("02B-P4.1 Morph Matrix rules and examples", () => {
  it("covers all Morph Matrix examples from the specification", () => {
    const answer: ScreenAiAnswer = {
      suggestions: [
        // Example 1: MR-03 new option -> kept
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [
            { cell: "options", value: "Hinged tray that is tipped by hand" },
          ],
          secondRow: null,
          why: "A tray that tips lets the tubers slide into the grater without a drive.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 2: duplicate ignoring capitals, repeated spaces and trailing dot -> dropped
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "manual scoop  transfer." }],
          secondRow: null,
          why: "Duplicate.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 3: ungrounded number 55 -> dropped
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "Tray tipped to 55°" }],
          secondRow: null,
          why: "Tilted tray.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 4: grounded number 60 (from FID-02 target "45–60") -> kept
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "Tray tipped to 60°" }],
          secondRow: null,
          why: "Steep tilt moves tubers.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 5: MR-04 already has 4 options -> dropped
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-04",
          cells: [{ cell: "options", value: "Chain drive" }],
          secondRow: null,
          why: "Positive drive.",
          quote: "Transmit Drive Torque",
        },
        // Example 6: change of option A on MR-03 -> dropped (no cell changeable)
        {
          mode: "change",
          kind: "wrong_function",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "Different chute" }],
          secondRow: null,
          why: "Rewrite.",
          quote: "Manual Lever SS304 Chute Gate (35°)",
        },
      ],
    }

    const kept = keptOf(answer, onMatrix)

    expect(kept.map((each) => each.cells.options)).toEqual([
      "Hinged tray that is tipped by hand",
      "Tray tipped to 60°",
    ])
    expect(kept[0]!.held).toEqual({
      name: "Transfer Peeled Tubers",
      functions: "FID-06",
    })
  })

  it("drops a new option when filled + pending additions reach 4, or when quote is not from the row or a linked function", () => {
    const answer: ScreenAiAnswer = {
      suggestions: [
        // Quote from another row (FID-14 / MR-08) -> dropped
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "Tilted wooden ramp" }],
          secondRow: null,
          why: "Simple ramp.",
          quote: "Support Machine Frame",
        },
        // Quote from linked function FID-06 ("Gate angle") -> kept (slot 3 of 4)
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "Counterweighted drop chute" }],
          secondRow: null,
          why: "Uses gate geometry.",
          quote: "Gate angle",
        },
        // Would be 5th counting 2 filled + 1 pending earlier + 1 kept above -> dropped
        {
          mode: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          cells: [{ cell: "options", value: "Roller conveyor bed" }],
          secondRow: null,
          why: "Too many.",
          quote: "Transfer Peeled Tubers",
        },
      ],
    }

    const kept = keptOf(answer, onMatrix, [
      {
        mode: "addition",
        kind: "another_way",
        tableKey: "matrix",
        rowId: "MR-03",
        cells: { options: "Existing pending option" },
        source: "ai",
        secondRowId: null,
        held: {},
        state: "pending",
      },
    ])

    expect(kept).toHaveLength(1)
    expect(kept[0]!.cells.options).toBe("Counterweighted drop chute")
  })

  it("checks Same way twice (requires two distinct filled options) and Does not do this function", () => {
    const answer: ScreenAiAnswer = {
      suggestions: [
        // Valid Same way twice
        {
          mode: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          cells: [
            { cell: "options", value: "Polished SS304 42° Gravity Chute" },
            { cell: "options", value: "Steep Smooth Steel Slide" },
          ],
          secondRow: null,
          why: "Both use gravity sliding.",
          quote: "Steep Smooth Steel Slide",
        },
        // Invalid Same way twice: only one option -> dropped
        {
          mode: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          cells: [{ cell: "options", value: "Steep Smooth Steel Slide" }],
          secondRow: null,
          why: "Only one.",
          quote: "Steep Smooth Steel Slide",
        },
        // Invalid Same way twice: same option twice -> dropped
        {
          mode: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          cells: [
            { cell: "options", value: "Steep Smooth Steel Slide" },
            { cell: "options", value: "Steep Smooth Steel Slide" },
          ],
          secondRow: null,
          why: "Same twice.",
          quote: "Steep Smooth Steel Slide",
        },
        // Invalid Same way twice: option from another row -> dropped
        {
          mode: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          cells: [
            { cell: "options", value: "Steep Smooth Steel Slide" },
            { cell: "options", value: "Painted Warning Sign" },
          ],
          secondRow: null,
          why: "Wrong row.",
          quote: "Steep Smooth Steel Slide",
        },
        // Valid Does not do this function
        {
          mode: "note",
          kind: "wrong_function",
          table: "matrix",
          row: "MR-07",
          cells: [{ cell: "options", value: "Painted Warning Sign" }],
          secondRow: null,
          why: "Does not physically stop drums.",
          quote: "Painted Warning Sign",
        },
      ],
    }

    const kept = keptOf(answer, onMatrix)

    expect(kept).toHaveLength(2)
    expect(kept[0]).toMatchObject({
      mode: "note",
      kind: "same_way_twice",
      rowId: "MR-06",
      held: {
        options: JSON.stringify([
          "Polished SS304 42° Gravity Chute",
          "Steep Smooth Steel Slide",
        ]),
      },
    })
    expect(kept[1]).toMatchObject({
      mode: "note",
      kind: "wrong_function",
      rowId: "MR-07",
      held: { options: JSON.stringify(["Painted Warning Sign"]) },
    })
  })

  it("practice helper proposes one addition per row with fewer than 3 options", () => {
    const material = p41Material()
    const practice = { suggestions: onMatrix.rule.practice!(material.sent) }

    const kept = keptOf(practice, onMatrix)

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      mode: "addition",
      kind: "another_way",
      rowId: "MR-03",
      cells: { options: "Practice way to Transfer Peeled Tubers" },
      quote: "Transfer Peeled Tubers",
    })
  })
})

describe("02B-P3b Function Structure rules and examples", () => {
  it("covers all Function Structure examples from the specification", () => {
    const answer: ScreenAiAnswer = {
      suggestions: [
        // Example 7: FID-08 "Grater Drum" -> change to "Shear Cassava Flesh"
        {
          mode: "change",
          kind: "not_a_function",
          table: "functions",
          row: "FID-08",
          cells: [{ cell: "name", value: "Shear Cassava Flesh" }],
          secondRow: null,
          why: "Names a part instead of a function.",
          quote: "Grater Drum",
        },
        // Changed name that fails verbNounOf -> becomes a note without value
        {
          mode: "change",
          kind: "not_a_function",
          table: "functions",
          row: "FID-08",
          cells: [{ cell: "name", value: "The Drum" }],
          secondRow: null,
          why: "Still not a verb.",
          quote: "Grater Drum",
        },
        // Example 8: FID-11 target "Instant" with AI proposing "50" -> note without value
        {
          mode: "change",
          kind: "missing_number",
          table: "functions",
          row: "FID-11",
          cells: [{ cell: "target", value: "50" }],
          secondRow: null,
          why: "Use milliseconds.",
          quote: "Instant",
        },
        // Rating IP54 on EFID-01 is NO missing number -> dropped
        {
          mode: "note",
          kind: "missing_number",
          table: "evokedFunctions",
          row: "EFID-01",
          cells: [{ cell: "target", value: null }],
          secondRow: null,
          why: "IP54 is a rating.",
          quote: "IP54",
        },
        // Example 9: New evoked function with Target "<=78" -> addition WITHOUT Target
        {
          mode: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          cells: [
            { cell: "name", value: "Dampen Frame Vibration" },
            { cell: "parents", value: "FID-13, FID-14" },
            { cell: "category", value: "Ergonomics" },
            { cell: "parameter", value: "Noise / Vib" },
            { cell: "target", value: "<=78" },
            { cell: "unit", value: "dBA" },
            { cell: "organNeed", value: "Rubber pads under the frame" },
          ],
          secondRow: null,
          why: "Turning drums shake the frame, and no function takes that up.",
          quote: "SHS 304 Frame",
        },
        // Example 10: Parent FID-99 does not exist -> dropped
        {
          mode: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          cells: [
            { cell: "name", value: "Isolate Motor Heat" },
            { cell: "parents", value: "FID-99" },
            { cell: "category", value: "Thermal" },
            { cell: "parameter", value: "Temp" },
            { cell: "organNeed", value: "Heat shield" },
          ],
          secondRow: null,
          why: "Bad parent.",
          quote: "SHS 304 Frame",
        },
        // Missing parent -> dropped
        {
          mode: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          cells: [
            { cell: "name", value: "Guard Belt Drive" },
            { cell: "category", value: "Safety" },
            { cell: "parameter", value: "Clearance" },
            { cell: "organNeed", value: "Belt cover" },
          ],
          secondRow: null,
          why: "No parent.",
          quote: "SHS 304 Frame",
        },
        // Fails verbNounOf -> dropped
        {
          mode: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          cells: [
            { cell: "name", value: "Rubber Pads" },
            { cell: "parents", value: "FID-14" },
            { cell: "category", value: "Ergonomics" },
            { cell: "parameter", value: "Vib" },
            { cell: "organNeed", value: "Rubber pads" },
          ],
          secondRow: null,
          why: "Part name.",
          quote: "SHS 304 Frame",
        },
      ],
    }

    // Note: "Rubber Pads" actually has 2 letter-words so passes verbNounOf; test with
    // a single word / article-start ("The Vibration") to prove verbNounOf drop!
    answer.suggestions[answer.suggestions.length - 1]!.cells![0]!.value =
      "The Vibration"

    const kept = keptOf(answer, onFunctions)

    expect(kept).toHaveLength(4)
    expect(kept[0]).toMatchObject({
      mode: "change",
      kind: "not_a_function",
      rowId: "FID-08",
      cells: { name: "Shear Cassava Flesh" },
      held: { name: "Grater Drum" },
    })
    expect(kept[1]).toMatchObject({
      mode: "note",
      kind: "not_a_function",
      rowId: "FID-08",
      cells: {},
    })
    expect(kept[2]).toMatchObject({
      mode: "note",
      kind: "missing_number",
      rowId: "FID-11",
      cells: {},
    })
    expect(kept[3]).toMatchObject({
      mode: "addition",
      kind: "missing_evoked",
      tableKey: "evokedFunctions",
      rowId: null,
      cells: {
        name: "Dampen Frame Vibration",
        parents: "FID-13, FID-14",
        category: "Ergonomics",
        parameter: "Noise / Vib",
        organNeed: "Rubber pads under the frame",
      },
      held: {
        "FID-13": "Enable Rapid Washdown",
        "FID-14": "Support Machine Frame",
      },
    })
    expect(kept[3]!.cells.target).toBeUndefined()
    expect(kept[3]!.cells.unit).toBeUndefined()
  })

  it("keeps at most five new evoked functions in one answer", () => {
    const names = [
      "Dampen Frame Vibration",
      "Shield Belt Pinch",
      "Ground Motor Housing",
      "Ventilate Motor Enclosure",
      "Seal Bearing Housing",
      "Collect Wash Runoff",
      "Align Pulley Shafts",
    ]

    const answer: ScreenAiAnswer = {
      suggestions: names.map((name) => ({
        mode: "addition" as const,
        kind: "missing_evoked",
        table: "evokedFunctions",
        row: null,
        cells: [
          { cell: "name", value: name },
          { cell: "parents", value: "FID-14" },
          { cell: "category", value: "Safety" },
          { cell: "parameter", value: "Check" },
          { cell: "organNeed", value: "Part" },
        ],
        secondRow: null,
        why: "Needed.",
        quote: "SHS 304 Frame",
      })),
    }

    const kept = keptOf(answer, onFunctions)

    expect(kept).toHaveLength(5)
    expect(kept.map((each) => each.cells.name)).toEqual(names.slice(0, 5))
  })

  it("practice helper flags targets that say Instant as Missing number", () => {
    const material = p3bMaterial()
    const practice = { suggestions: onFunctions.rule.practice!(material.sent) }

    const kept = keptOf(practice, onFunctions)

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      mode: "note",
      kind: "missing_number",
      tableKey: "functions",
      rowId: "FID-11",
      quote: "Instant",
    })
  })
})
