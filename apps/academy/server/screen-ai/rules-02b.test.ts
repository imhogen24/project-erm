import { describe, expect, it } from "vitest"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"

import "@/lib/tools"
import { tableOf } from "@/lib/gate"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"
import {
  sampleFunctions,
  sampleMatrix,
  sampleTransformation,
} from "@/samples/concepts"

import { checkedScreenSuggestions } from "./checks"
import { screenMaterialOf } from "./material"
import { functionStructureRules, morphMatrixRules } from "./rules-02b"
import type { ScreenAiAnswer } from "./schema"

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

const p3bMaterial = () =>
  screenMaterialOf({
    tool: functionStructure,
    values: p3bPayload,
    otherScreens: {
      [TRANSFORMATION]: { tool: transformation, values: p3aPayload },
      [MORPH_MATRIX]: { tool: morphMatrix, values: p41Payload },
    },
    rules: functionStructureRules,
  })!

const p41Material = () =>
  screenMaterialOf({
    tool: morphMatrix,
    values: p41Payload,
    otherScreens: {
      [FUNCTION_STRUCTURE]: { tool: functionStructure, values: p3bPayload },
    },
    rules: morphMatrixRules,
  })!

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
    expect(material.written.includes("A")).toBe(false)
    expect(
      material.written.includes("A: Manual Lever SS304 Chute Gate (35°)")
    ).toBe(false)
  })
})

describe("02B AI rules: the columns of each table that is sent", () => {
  // Every column by name, so one that is added to the rules has to be meant.
  const columnsOf = (
    tables: Readonly<
      Record<
        string,
        readonly {
          cells: Readonly<Record<string, string>>
          listItems: Readonly<Record<string, readonly string[]>>
        }[]
      >
    >
  ) =>
    Object.fromEntries(
      Object.entries(tables).map(([key, rows]) => [
        key,
        [...Object.keys(rows[0]!.cells), ...Object.keys(rows[0]!.listItems)],
      ])
    )

  it("P3b", () => {
    const { tables, otherTables } = p3bMaterial()

    expect(columnsOf(tables)).toEqual({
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
    expect(columnsOf(otherTables[TRANSFORMATION]!)).toEqual({
      stages: ["id", "name", "activity", "principle"],
    })
    expect(columnsOf(otherTables[MORPH_MATRIX]!)).toEqual({
      matrix: ["id", "name", "options"],
    })
  })

  it("P4.1", () => {
    const { tables, otherTables } = p41Material()

    expect(columnsOf(tables)).toEqual({
      matrix: ["id", "functions", "name", "options"],
    })
    expect(columnsOf(otherTables[FUNCTION_STRUCTURE]!)).toEqual({
      functions: ["id", "name", "parameter", "unit", "target"],
      evokedFunctions: ["id", "name", "parents"],
    })
  })
})

describe("02B-P4.1 Morph Matrix rules and examples", () => {
  it("covers all Morph Matrix examples from the specification", () => {
    const material = p41Material()

    const answer: ScreenAiAnswer = {
      suggestions: [
        // Example 1: MR-03 new option -> kept
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [
            { key: "solution", value: "Hinged tray that is tipped by hand" },
          ],
          options: null,
          why: "A tray that tips lets the tubers slide into the grater without a drive.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 2: duplicate ignoring capitals, repeated spaces and trailing dot -> dropped
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "manual scoop  transfer." }],
          options: null,
          why: "Duplicate.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 3: ungrounded number 55 -> dropped
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "Tray tipped to 55°" }],
          options: null,
          why: "Tilted tray.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 4: grounded number 60 (from FID-02 target "45–60") -> kept
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "Tray tipped to 60°" }],
          options: null,
          why: "Steep tilt moves tubers.",
          quote: "Transfer Peeled Tubers",
        },
        // Example 5: MR-04 already has 4 options -> dropped
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-04",
          column: "options",
          cells: [{ key: "solution", value: "Chain drive" }],
          options: null,
          why: "Positive drive.",
          quote: "Transmit Drive Torque",
        },
        // Example 6: change of option A on MR-03 -> dropped (no cell changeable)
        {
          sort: "change",
          kind: "wrong_function",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "Different chute" }],
          options: null,
          why: "Rewrite.",
          quote: "Manual Lever SS304 Chute Gate (35°)",
        },
      ],
    }

    const kept = checkedScreenSuggestions(answer, morphMatrixRules, {
      material,
      read: p41Payload,
      now: p41Payload,
      otherNow: { [FUNCTION_STRUCTURE]: p3bPayload },
      earlier: [],
    })

    expect(kept.map((each) => each.cells.solution)).toEqual([
      "Hinged tray that is tipped by hand",
      "Tray tipped to 60°",
    ])
    expect(kept[0]!.held).toEqual({
      name: "Transfer Peeled Tubers",
      functions: "FID-06",
    })
  })

  it("drops a new option when filled + pending additions reach 4, or when quote is not from the row or a linked function", () => {
    const material = p41Material()

    const answer: ScreenAiAnswer = {
      suggestions: [
        // Quote from another row (FID-14 / MR-08) -> dropped
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "Tilted wooden ramp" }],
          options: null,
          why: "Simple ramp.",
          quote: "Support Machine Frame",
        },
        // Quote from linked function FID-06 ("Gate angle") -> kept (slot 3 of 4)
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "Counterweighted drop chute" }],
          options: null,
          why: "Uses gate geometry.",
          quote: "Gate angle",
        },
        // Would be 5th counting 2 filled + 1 pending earlier + 1 kept above -> dropped
        {
          sort: "addition",
          kind: "another_way",
          table: "matrix",
          row: "MR-03",
          column: "options",
          cells: [{ key: "solution", value: "Roller conveyor bed" }],
          options: null,
          why: "Too many.",
          quote: "Transfer Peeled Tubers",
        },
      ],
    }

    const kept = checkedScreenSuggestions(answer, morphMatrixRules, {
      material,
      read: p41Payload,
      now: p41Payload,
      otherNow: { [FUNCTION_STRUCTURE]: p3bPayload },
      earlier: [
        {
          sort: "addition",
          kind: "another_way",
          tableKey: "matrix",
          rowId: "MR-03",
          columnKey: "options",
          cells: { solution: "Existing pending option" },
          held: {},
          optionTexts: null,
          state: "pending",
        },
      ],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]!.cells.solution).toBe("Counterweighted drop chute")
  })

  it("checks Same way twice (requires two distinct filled options) and Does not do this function", () => {
    const material = p41Material()

    const answer: ScreenAiAnswer = {
      suggestions: [
        // Valid Same way twice
        {
          sort: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          column: "options",
          cells: null,
          options: [
            "Polished SS304 42° Gravity Chute",
            "Steep Smooth Steel Slide",
          ],
          why: "Both use gravity sliding.",
          quote: "Steep Smooth Steel Slide",
        },
        // Invalid Same way twice: only one option -> dropped
        {
          sort: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          column: "options",
          cells: null,
          options: ["Steep Smooth Steel Slide"],
          why: "Only one.",
          quote: "Steep Smooth Steel Slide",
        },
        // Invalid Same way twice: same option twice -> dropped
        {
          sort: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          column: "options",
          cells: null,
          options: ["Steep Smooth Steel Slide", "Steep Smooth Steel Slide"],
          why: "Same twice.",
          quote: "Steep Smooth Steel Slide",
        },
        // Invalid Same way twice: option from another row -> dropped
        {
          sort: "note",
          kind: "same_way_twice",
          table: "matrix",
          row: "MR-06",
          column: "options",
          cells: null,
          options: ["Steep Smooth Steel Slide", "Painted Warning Sign"],
          why: "Wrong row.",
          quote: "Steep Smooth Steel Slide",
        },
        // Valid Does not do this function
        {
          sort: "note",
          kind: "wrong_function",
          table: "matrix",
          row: "MR-07",
          column: "options",
          cells: null,
          options: ["Painted Warning Sign"],
          why: "Does not physically stop drums.",
          quote: "Painted Warning Sign",
        },
      ],
    }

    const kept = checkedScreenSuggestions(answer, morphMatrixRules, {
      material,
      read: p41Payload,
      now: p41Payload,
      otherNow: { [FUNCTION_STRUCTURE]: p3bPayload },
      earlier: [],
    })

    expect(kept).toHaveLength(2)
    expect(kept[0]).toMatchObject({
      sort: "note",
      kind: "same_way_twice",
      rowId: "MR-06",
      optionTexts: [
        "Polished SS304 42° Gravity Chute",
        "Steep Smooth Steel Slide",
      ],
    })
    expect(kept[1]).toMatchObject({
      sort: "note",
      kind: "wrong_function",
      rowId: "MR-07",
      optionTexts: ["Painted Warning Sign"],
    })
  })

  it("practice helper proposes one addition per row with fewer than 3 options", () => {
    const material = p41Material()
    const practice = morphMatrixRules.practice!(material)

    const kept = checkedScreenSuggestions(practice, morphMatrixRules, {
      material,
      read: p41Payload,
      now: p41Payload,
      otherNow: { [FUNCTION_STRUCTURE]: p3bPayload },
      earlier: [],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      sort: "addition",
      kind: "another_way",
      rowId: "MR-03",
      cells: { solution: "Practice way to Transfer Peeled Tubers" },
      quote: "Transfer Peeled Tubers",
    })
  })
})

describe("02B-P3b Function Structure rules and examples", () => {
  it("covers all Function Structure examples from the specification", () => {
    const material = p3bMaterial()

    const answer: ScreenAiAnswer = {
      suggestions: [
        // Example 7: FID-08 "Grater Drum" -> change to "Shear Cassava Flesh"
        {
          sort: "change",
          kind: "not_a_function",
          table: "functions",
          row: "FID-08",
          column: "name",
          cells: [{ key: "name", value: "Shear Cassava Flesh" }],
          options: null,
          why: "Names a part instead of a function.",
          quote: "Grater Drum",
        },
        // Changed name that fails verbNounOf -> becomes a note without value
        {
          sort: "change",
          kind: "not_a_function",
          table: "functions",
          row: "FID-08",
          column: "name",
          cells: [{ key: "name", value: "The Drum" }],
          options: null,
          why: "Still not a verb.",
          quote: "Grater Drum",
        },
        // Example 8: FID-11 target "Instant" with AI proposing "50" -> note without value
        {
          sort: "change",
          kind: "missing_number",
          table: "functions",
          row: "FID-11",
          column: "target",
          cells: [{ key: "target", value: "50" }],
          options: null,
          why: "Use milliseconds.",
          quote: "Instant",
        },
        // Rating IP54 on EFID-01 is NO missing number -> dropped
        {
          sort: "note",
          kind: "missing_number",
          table: "evokedFunctions",
          row: "EFID-01",
          column: "target",
          cells: null,
          options: null,
          why: "IP54 is a rating.",
          quote: "IP54",
        },
        // Example 9: New evoked function with Target "<=78" -> addition WITHOUT Target
        {
          sort: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          column: null,
          cells: [
            { key: "name", value: "Dampen Frame Vibration" },
            { key: "parents", value: "FID-13, FID-14" },
            { key: "category", value: "Ergonomics" },
            { key: "parameter", value: "Noise / Vib" },
            { key: "target", value: "<=78" },
            { key: "unit", value: "dBA" },
            { key: "organNeed", value: "Rubber pads under the frame" },
          ],
          options: null,
          why: "Turning drums shake the frame, and no function takes that up.",
          quote: "SHS 304 Frame",
        },
        // Example 10: Parent FID-99 does not exist -> dropped
        {
          sort: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          column: null,
          cells: [
            { key: "name", value: "Isolate Motor Heat" },
            { key: "parents", value: "FID-99" },
            { key: "category", value: "Thermal" },
            { key: "parameter", value: "Temp" },
            { key: "organNeed", value: "Heat shield" },
          ],
          options: null,
          why: "Bad parent.",
          quote: "SHS 304 Frame",
        },
        // Missing parent -> dropped
        {
          sort: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          column: null,
          cells: [
            { key: "name", value: "Guard Belt Drive" },
            { key: "category", value: "Safety" },
            { key: "parameter", value: "Clearance" },
            { key: "organNeed", value: "Belt cover" },
          ],
          options: null,
          why: "No parent.",
          quote: "SHS 304 Frame",
        },
        // Fails verbNounOf -> dropped
        {
          sort: "addition",
          kind: "missing_evoked",
          table: "evokedFunctions",
          row: null,
          column: null,
          cells: [
            { key: "name", value: "Rubber Pads" },
            { key: "parents", value: "FID-14" },
            { key: "category", value: "Ergonomics" },
            { key: "parameter", value: "Vib" },
            { key: "organNeed", value: "Rubber pads" },
          ],
          options: null,
          why: "Part name.",
          quote: "SHS 304 Frame",
        },
      ],
    }

    // Note: "Rubber Pads" actually has 2 letter-words so passes verbNounOf; test with
    // a single word / article-start ("The Vibration") to prove verbNounOf drop!
    answer.suggestions[answer.suggestions.length - 1]!.cells![0]!.value =
      "The Vibration"

    const kept = checkedScreenSuggestions(answer, functionStructureRules, {
      material,
      read: p3bPayload,
      now: p3bPayload,
      otherNow: { [TRANSFORMATION]: p3aPayload, [MORPH_MATRIX]: p41Payload },
      earlier: [],
    })

    expect(kept).toHaveLength(4)
    expect(kept[0]).toMatchObject({
      sort: "change",
      kind: "not_a_function",
      rowId: "FID-08",
      cells: { name: "Shear Cassava Flesh" },
      held: { name: "Grater Drum" },
    })
    expect(kept[1]).toMatchObject({
      sort: "note",
      kind: "not_a_function",
      rowId: "FID-08",
      cells: {},
    })
    expect(kept[2]).toMatchObject({
      sort: "note",
      kind: "missing_number",
      rowId: "FID-11",
      columnKey: "target",
      cells: {},
    })
    expect(kept[3]).toMatchObject({
      sort: "addition",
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
    const material = p3bMaterial()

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
        sort: "addition" as const,
        kind: "missing_evoked",
        table: "evokedFunctions",
        row: null,
        column: null,
        cells: [
          { key: "name", value: name },
          { key: "parents", value: "FID-14" },
          { key: "category", value: "Safety" },
          { key: "parameter", value: "Check" },
          { key: "organNeed", value: "Part" },
        ],
        options: null,
        why: "Needed.",
        quote: "SHS 304 Frame",
      })),
    }

    const kept = checkedScreenSuggestions(answer, functionStructureRules, {
      material,
      read: p3bPayload,
      now: p3bPayload,
      otherNow: { [TRANSFORMATION]: p3aPayload, [MORPH_MATRIX]: p41Payload },
      earlier: [],
    })

    expect(kept).toHaveLength(5)
    expect(kept.map((each) => each.cells.name)).toEqual(names.slice(0, 5))
  })

  it("practice helper flags targets that say Instant as Missing number", () => {
    const material = p3bMaterial()
    const practice = functionStructureRules.practice!(material)

    const kept = checkedScreenSuggestions(practice, functionStructureRules, {
      material,
      read: p3bPayload,
      now: p3bPayload,
      otherNow: { [TRANSFORMATION]: p3aPayload, [MORPH_MATRIX]: p41Payload },
      earlier: [],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      sort: "note",
      kind: "missing_number",
      tableKey: "functions",
      rowId: "FID-11",
      columnKey: "target",
      quote: "Instant",
    })
  })
})
