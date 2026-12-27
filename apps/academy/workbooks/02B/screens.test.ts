import type { JsonObject } from "@imhogen/engine/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  coverageOf,
  functionValues,
  matrixValues,
  organValues,
  verbNounOf,
} from "@/lib/concept-work"
import { gateOf } from "@/lib/gates"
import { problemsIn } from "@/lib/live-values"
import {
  FUNCTION_STRUCTURE,
  MORPH_MATRIX,
  ORGANS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import {
  sampleFunctions,
  sampleMatrix,
  sampleOrgans,
  sampleTransformation,
} from "@/scripts/db/seed-concepts"

const FILE = "file:00000000-0000-4000-8000-000000000001"

const drawn = (...fields: string[]) =>
  Object.fromEntries(
    fields.map((field) => [field, { scene: FILE, image: FILE }])
  )

// As each is saved, with the IDs the app gives.
const samples: Record<string, JsonObject> = Object.fromEntries(
  [
    [TRANSFORMATION, { ...sampleTransformation, ...drawn("processDiagram") }],
    [FUNCTION_STRUCTURE, { ...sampleFunctions, ...drawn("blockDiagram") }],
    [MORPH_MATRIX, sampleMatrix],
    [
      ORGANS,
      { ...sampleOrgans, ...drawn("arrangementSketch", "organSchematic") },
    ],
  ].map(([id, sample]) => {
    const toolId = z.string().parse(id)

    // SAFETY: each second entry is a payload.
    return [toolId, withGivenIds(toolId, undefined, sample as JsonObject)]
  })
)

const rowsOf = z.array(z.record(z.string(), z.json()))

const rows = (payload: JsonObject, table: string) =>
  rowsOf.parse(payload[table])

const changed = (
  toolId: string,
  table: string,
  change: (row: JsonObject, index: number) => JsonObject | undefined
): JsonObject => ({
  ...samples[toolId],
  [table]: rows(samples[toolId]!, table).flatMap(
    (row, index) => change(row, index) ?? []
  ),
})

// One cell of a row changed.
const withCell = (
  toolId: string,
  table: string,
  at: number,
  cell: JsonObject
) =>
  changed(toolId, table, (row, index) =>
    index === at ? { ...row, ...cell } : row
  )

const without = (toolId: string, table: string, id: string) =>
  changed(toolId, table, (row) => (row.id === id ? undefined : row))

// What the server refuses of the screen itself, without the hidden count.
const refused = (toolId: string, payload: JsonObject) => {
  const hidden = getTool(toolId)!.fields.flatMap(({ key, hidden }) =>
    hidden ? [key] : []
  )

  const checked = validateRecord(
    toolId,
    Object.fromEntries(
      Object.entries(payload).filter(([key]) => !hidden.includes(key))
    ),
    { forSubmit: true }
  )

  return [...(checked.ok ? [] : checked.errors), ...problemsIn(toolId, payload)]
}

// The tool as its page has it, with the rows of the other screens.
const toolWith = (toolId: string, options: readonly string[]) => {
  const tool = getTool(toolId)!

  return {
    fields: tool.fields.map((field) =>
      field.type === "table"
        ? {
            ...field,
            columns: field.columns.map((column) =>
              column.type === "select" &&
              Array.isArray(column.optionsFrom) &&
              column.optionsFrom.some(({ tool: from }) => from)
                ? { ...column, options: [...options] }
                : column
            ),
          }
        : field
    ),
  }
}

const listed = (toolId: string, ...tables: string[]) =>
  tables.flatMap((table) =>
    rows(samples[toolId]!, table).map(({ id, name }) => `${id}: ${name}`)
  )

const allOptions = [
  ...listed(TRANSFORMATION, "stages"),
  ...listed(FUNCTION_STRUCTURE, "functions", "evokedFunctions"),
]

const typed = (toolId: string, payload: JsonObject) =>
  typedProblems(toolId, payload, toolWith(toolId, allOptions))

const ids = [TRANSFORMATION, FUNCTION_STRUCTURE, MORPH_MATRIX, ORGANS]

describe("the four screens", () => {
  it.each(ids)("%s takes the sheet's sample as complete", (id) => {
    expect(refused(id, samples[id]!)).toEqual([])
    expect(typed(id, samples[id]!)).toEqual([])
  })

  it.each(ids)("%s needs every typed cell and every drawing", (id) => {
    for (const field of getTool(id)!.fields) {
      if (field.type === "drawing") {
        expect(
          refused(id, { ...samples[id], [field.key]: null })
        ).toMatchObject([{ field: field.key }])
      }

      if (field.type !== "table") {
        continue
      }

      for (const { key, systemFilled, numbered } of field.columns) {
        if (
          systemFilled ||
          numbered ||
          field.fixedRows?.[0]?.[key] ||
          ["environment", "informationSystem"].includes(key)
        ) {
          continue
        }

        expect(
          refused(id, withCell(id, field.key, 1, { [key]: "" })),
          `${field.key} ${key}`
        ).toContainEqual(
          expect.objectContaining({ field: field.key, row: 1, column: key })
        )
      }
    }
  })

  it.each([
    [TRANSFORMATION, "stages", 5],
    [FUNCTION_STRUCTURE, "functions", 10],
    [FUNCTION_STRUCTURE, "evokedFunctions", 4],
    [MORPH_MATRIX, "matrix", 8],
    [ORGANS, "organs", 8],
  ])("%s %s needs at least %i rows and opens on as many", (id, key, least) => {
    const table = getTool(id)!.fields.find((field) => field.key === key)!

    expect(table).toMatchObject({ leastRows: least, startsWithRow: least })
    expect(
      refused(
        id,
        changed(id, key, (row, index) => (index < least - 1 ? row : undefined))
      )
    ).toContainEqual({ field: key, message: `Add at least ${least} rows.` })
  })

  it("holds the four operands and no other row", () => {
    const { operands } = samples[TRANSFORMATION]!

    for (const wrong of [
      [...rowsOf.parse(operands), {}],
      rowsOf.parse(operands).slice(1),
    ]) {
      expect(
        refused(TRANSFORMATION, { ...samples[TRANSFORMATION], operands: wrong })
      ).not.toEqual([])
    }
  })

  it("says nothing yet of rows nobody wrote in, which the phase counts", () => {
    const blank = {
      operands: rows(samples[TRANSFORMATION]!, "operands").map(
        ({ operand }) => ({ operand: operand! })
      ),
      stages: [{}, {}, {}, {}, {}],
    }

    expect(typed(TRANSFORMATION, blank)).toEqual([])
    expect(problemsIn(TRANSFORMATION, blank)).toHaveLength(5)
    expect(
      typed(MORPH_MATRIX, { matrix: Array.from({ length: 8 }, () => ({})) })
    ).toEqual([])
    expect(
      typed(ORGANS, {
        organs: Array.from({ length: 8 }, () => ({ frozen: "No" })),
      })
    ).toEqual([])
  })
})

describe("Verb + Noun", () => {
  it.each([
    ["Contain Raw Tubers", "OK"],
    ["Tubers", "Add a verb and a noun"],
    ["Torque 15", "Add a verb and a noun"],
    ["The Drum", "Add a verb and a noun"],
    ["", "-"],
    ["  ", "-"],
    ["  peel   tubers ", "OK"],
    ...["a", "an", "the", "of", "for", "to", "and", "with"].map((word) => [
      `${word} Drum Shaft`,
      "Add a verb and a noun",
    ]),
  ])("of %j is %s", (name, result) => {
    expect(verbNounOf(name)).toBe(result)
  })

  it.each(["functions", "evokedFunctions"])(
    "says how to write one of the %s, and only while it is wrong",
    (table) => {
      const problems = (name: string) =>
        typed(
          FUNCTION_STRUCTURE,
          withCell(FUNCTION_STRUCTURE, table, 2, { name })
        ).filter(({ column }) => column === "name")

      expect(problems("Tubers")).toEqual([
        {
          field: table,
          row: 2,
          column: "name",
          message: 'Start with a verb, then a noun, such as "Peel Tubers".',
        },
      ])
      expect(problems("Peel Tubers")).toEqual([])
      expect(problems("")).toEqual([])
    }
  )
})

describe("the function structure", () => {
  const refs = (payload: JsonObject) =>
    Object.fromEntries(
      rows(functionValues(payload), "functions").map(({ id, evokedRef }) => [
        id,
        evokedRef,
      ])
    )

  it("works out Evoked Ref from the parents", () => {
    expect(refs(samples[FUNCTION_STRUCTURE]!)).toMatchObject({
      "FID-02": "EFID-02",
      "FID-03": "-",
      "FID-07": "EFID-04",
      "FID-08": "EFID-02",
      "FID-14": "EFID-06",
    })
    expect(
      refs(
        withCell(FUNCTION_STRUCTURE, "evokedFunctions", 4, {
          parents: "FID-02, FID-03",
        })
      )
    ).toMatchObject({
      "FID-02": "EFID-02, EFID-05",
      "FID-03": "EFID-05",
      "FID-10": "-",
    })
  })

  it("never shows the stand-in of a row that has no ID yet", () => {
    expect(
      refs(
        withCell(FUNCTION_STRUCTURE, "evokedFunctions", 4, {
          id: "new:1",
          parents: "FID-03",
        })
      )["FID-03"]
    ).toBe("-")
  })

  it("counts the functions that have a name", () => {
    expect(functionValues(samples[FUNCTION_STRUCTURE]!)).toMatchObject({
      functionCount: "14",
      evokedCount: "6",
      totalCount: "20",
    })
    expect(
      functionValues(
        withCell(FUNCTION_STRUCTURE, "functions", 0, { name: " " })
      )
    ).toMatchObject({ functionCount: "13", totalCount: "19" })
  })

  it("is Mapped only with every typed cell of the row", () => {
    const status = (cell: JsonObject) =>
      rows(
        computedCells(
          getTool(FUNCTION_STRUCTURE)!.fields,
          withCell(FUNCTION_STRUCTURE, "evokedFunctions", 0, cell)
        ),
        "evokedFunctions"
      )[0]!.status

    expect(status({})).toBe("Mapped")

    for (const key of [
      "name",
      "parents",
      "category",
      "parameter",
      "unit",
      "target",
      "organNeed",
    ]) {
      expect(status({ [key]: "" }), key).toBe("Open")
    }
  })
})

describe("the weights", () => {
  const weighing = (...weights: number[]): JsonObject => ({
    matrix: weights.map((weight, index) => ({
      ...rows(samples[MORPH_MATRIX]!, "matrix")[index],
      weight,
    })),
  })

  const said = (payload: JsonObject) =>
    problemsIn(MORPH_MATRIX, payload).filter(({ row }) => row === undefined)

  it.each([
    [[20, 10, 10, 15, 20, 8, 10, 7], "100.0%"],
    [[33.33, 33.33, 33.34], "100.0%"],
  ])("%j total %s, which is valid", (weights, total) => {
    expect(matrixValues(weighing(...weights)).totalWeight).toBe(total)
    expect(said(weighing(...weights))).toEqual([])
  })

  it.each([
    [[20, 10, 10, 15, 20, 8, 10, 5], "98.0%"],
    // One decimal would read as 100.0%.
    [[33.33, 33.33, 33.3], "99.96%"],
    [[60, 60], "120.0%"],
  ])("%j total %s, which is not", (weights, total) => {
    expect(matrixValues(weighing(...weights)).totalWeight).toBe(total)
    expect(said(weighing(...weights))).toEqual([
      {
        field: "matrix",
        message: `The weights total ${total}. They must total 100%.`,
      },
    ])
  })

  it("are each above 0, though a draft keeps one that is not", () => {
    const none = withCell(MORPH_MATRIX, "matrix", 2, { weight: 0 })

    expect(typed(MORPH_MATRIX, none)).toContainEqual({
      field: "matrix",
      row: 2,
      column: "weight",
      message: "The weight must be more than 0.",
    })
    expect(
      validateRecord(
        MORPH_MATRIX,
        { matrix: none.matrix! },
        { forSubmit: false }
      ).ok
    ).toBe(true)
  })
})

describe("the options", () => {
  const options = (...texts: string[]) => ({
    options: texts.map((solution) => ({ solution })),
  })

  it.each([
    [[], "Add options"],
    [["Drum", "Brush"], "Add options"],
    [["Drum", "Brush", " "], "Add options"],
    [["Drum", "Brush", "Disc"], "3 or more"],
    [["Drum", "Brush", "Disc", "Cage", "Belt"], "3 or more"],
  ])("%j are covered: %s", (texts, coverage) => {
    expect(coverageOf(options(...texts))).toBe(coverage)

    const payload = withCell(MORPH_MATRIX, "matrix", 2, options(...texts))

    const expected =
      coverage === "3 or more"
        ? []
        : [
            {
              field: "matrix",
              row: 2,
              column: "options",
              message: "Add at least 3 options.",
            },
          ]

    expect(typed(MORPH_MATRIX, payload)).toEqual(expected)
    expect(refused(MORPH_MATRIX, payload)).toEqual(expected)
  })

  it("beyond the third may not be empty", () => {
    const payload = withCell(
      MORPH_MATRIX,
      "matrix",
      2,
      options("Drum", "Brush", "Disc", "")
    )

    for (const found of [typed, refused]) {
      expect(found(MORPH_MATRIX, payload)).toMatchObject([
        { row: 2, column: "options", message: "Option D needs a solution" },
      ])
    }
  })
})

describe("a function in two rows of the matrix", () => {
  it("is named in both", () => {
    expect(
      typed(
        MORPH_MATRIX,
        withCell(MORPH_MATRIX, "matrix", 0, {
          functions: "FID-02, FID-06",
        })
      )
    ).toEqual(
      [0, 2].map((row) => ({
        field: "matrix",
        row,
        column: "functions",
        message: "FID-06 is already in another row.",
      }))
    )
  })
})

describe("the operands and the stages", () => {
  it.each<[string, JsonObject, number]>([
    ["neither", { environment: "", informationSystem: " " }, 1],
    ["only the environment", { informationSystem: "" }, 0],
    ["only the information system", { environment: "" }, 0],
  ])("Energy with %s", (_, cell, count) => {
    expect(
      typed(TRANSFORMATION, withCell(TRANSFORMATION, "operands", 1, cell))
    ).toEqual(
      Array.from({ length: count }, () => ({
        field: "operands",
        row: 1,
        column: "environment",
        message: "Fill in the environment, the information system or both.",
      }))
    )
  })

  it.each([
    [0, { previous: "SID-02" }],
    [6, { next: "SID-01" }],
  ])("need a first and a last stage", (row, cell) => {
    expect(
      typed(TRANSFORMATION, withCell(TRANSFORMATION, "stages", row, cell))
    ).toEqual([
      {
        field: "stages",
        message: "One stage must be the first and one the last.",
      },
    ])
  })

  it("keep their IDs and their picks when one is removed, which is then wrong where it was picked", () => {
    const fewer = without(TRANSFORMATION, "stages", "SID-03")
    const stages = rows(fewer, "stages")

    expect(stages.map(({ id }) => id)).toEqual([
      "SID-01",
      "SID-02",
      "SID-04",
      "SID-05",
      "SID-06",
      "SID-07",
    ])
    expect(stages.map(({ previous }) => previous)).toEqual([
      "-",
      "SID-01",
      "SID-03",
      "SID-04",
      "SID-05",
      "SID-06",
    ])

    for (const found of [typed, refused]) {
      expect(found(TRANSFORMATION, fewer)).toEqual(
        [
          {
            field: "stages",
            row: 2,
            column: "previous",
            message: "SID-03 is not one of the options",
          },
          {
            field: "stages",
            row: 1,
            column: "next",
            message: "SID-03 is not one of the options",
          },
        ].toSorted((one, other) => one.column.localeCompare(other.column) * -1)
      )
    }
  })

  it("are never their own neighbour", () => {
    expect(
      refused(
        TRANSFORMATION,
        withCell(TRANSFORMATION, "stages", 2, { next: "SID-03" })
      )
    ).toMatchObject([{ row: 2, column: "next" }])
  })
})

describe("the organs", () => {
  it("count what is frozen", () => {
    expect(organValues(samples[ORGANS]!)).toEqual({
      organCount: "8",
      frozenCount: "8 of 8",
    })
    expect(
      organValues(withCell(ORGANS, "organs", 4, { frozen: "No" })).frozenCount
    ).toBe("7 of 8")
  })
})

const run = (
  id: string,
  changes: Record<string, JsonObject | undefined> = {}
) =>
  gateOf("02B")
    .checks.find((check) => check.id === id)!
    .run({
      records: { ...samples, ...changes },
      limits: {
        budget_cap: null,
        max_dry_mass: null,
        min_safety_factor: 2,
        min_believe_score: 0.8,
        min_problems: null,
        min_stakeholders: null,
      },
    })

describe("the checks", () => {
  it.each([
    ["G-2.1", "4 of 4 operands, 5 of 5 operators, 7 stages"],
    ["G-2.2", "14 functions, 6 evoked"],
    ["G-2.3", "100.0%, 8 of 8 rows"],
    ["G-2.6", "8 of 8"],
  ])("%s passes with the sheet's sample", (id, found) => {
    expect(run(id)).toEqual({ found })
  })

  it.each([
    ["G-2.1", TRANSFORMATION],
    ["G-2.2", FUNCTION_STRUCTURE],
    ["G-2.3", MORPH_MATRIX],
    ["G-2.6", ORGANS],
  ])("%s fails with nothing filled in", (id, screen) => {
    expect(run(id, { [screen]: undefined }).problem).toBeDefined()
  })

  it("G-2.1 names the operands and the operators that are missing", () => {
    expect(
      run("G-2.1", {
        [TRANSFORMATION]: withCell(TRANSFORMATION, "operands", 1, {
          environment: "",
          informationSystem: "",
        }),
      })
    ).toEqual({
      found: "3 of 4 operands, 5 of 5 operators, 7 stages",
      problem: "Not mapped yet: Energy (E).",
    })

    const everywhere = (cell: JsonObject) =>
      run("G-2.1", {
        [TRANSFORMATION]: changed(TRANSFORMATION, "operands", (row) => ({
          ...row,
          ...cell,
        })),
      })

    expect(everywhere({ informationSystem: "" })).toEqual({
      found: "3 of 4 operands, 4 of 5 operators, 7 stages",
      problem: "Not mapped yet: Information (I), Information System (IS).",
    })
    // Four operands and one operator: five at most.
    expect(everywhere({ humanSystem: "", technicalSystem: "" }).problem).toBe(
      "Not mapped yet: Material (M), Energy (E), Information (I), Living Thing (L), Human System (HuS) and 1 more."
    )
  })

  it.each(["input", "process", "output", "managementSystem"])(
    "G-2.1 needs the %s of an operand",
    (key) => {
      expect(
        run("G-2.1", {
          [TRANSFORMATION]: withCell(TRANSFORMATION, "operands", 0, {
            [key]: "",
          }),
        }).problem
      ).toBe("Not mapped yet: Material (M).")
    }
  )

  it("G-2.1 counts the stages that have a name", () => {
    expect(
      run("G-2.1", {
        [TRANSFORMATION]: changed(TRANSFORMATION, "stages", (row, index) =>
          index < 4 ? row : { id: row.id! }
        ),
      })
    ).toEqual({
      found: "4 of 4 operands, 5 of 5 operators, 4 stages",
      problem: "4 of 5 stages.",
    })
  })

  it("G-2.2 names each function that is not ready", () => {
    const failing = (table: string, row: number, cell: JsonObject) =>
      run("G-2.2", {
        [FUNCTION_STRUCTURE]: withCell(FUNCTION_STRUCTURE, table, row, cell),
      }).problem

    expect(failing("functions", 3, { name: "Tubers" })).toBe(
      "Not ready: FID-04."
    )
    expect(failing("functions", 3, { stages: "" })).toBe("Not ready: FID-04.")
    expect(failing("evokedFunctions", 1, { name: "The Drum" })).toBe(
      "Not ready: EFID-02."
    )
    expect(failing("evokedFunctions", 1, { parents: "" })).toBe(
      "Not ready: EFID-02."
    )
  })

  it("G-2.2 names a function linked to a stage or a parent that was removed", () => {
    expect(
      run("G-2.2", {
        [TRANSFORMATION]: without(TRANSFORMATION, "stages", "SID-03"),
      }).problem
    ).toBe("Not ready: FID-05, FID-14.")
    // One that is still there does not make up for one that is gone.
    expect(
      run("G-2.2", {
        [FUNCTION_STRUCTURE]: withCell(
          FUNCTION_STRUCTURE,
          "evokedFunctions",
          1,
          { parents: "FID-02, FID-99" }
        ),
      }).problem
    ).toBe("Not ready: EFID-02.")
  })

  it("G-2.2 says when there are too few", () => {
    const sample = samples[FUNCTION_STRUCTURE]!

    expect(
      run("G-2.2", {
        [FUNCTION_STRUCTURE]: {
          functions: rows(sample, "functions").slice(0, 9),
          evokedFunctions: rows(sample, "evokedFunctions").slice(0, 3),
        },
      })
    ).toEqual({
      found: "9 functions, 3 evoked",
      problem: "9 of 10 functions. 3 of 4 evoked functions.",
    })
  })

  it("G-2.3 says the total, the rows that miss options, or both", () => {
    const lighter = { weight: 5 }
    const two = { options: [{ solution: "Drum" }, { solution: "Brush" }] }

    const failing = (payload: JsonObject) =>
      run("G-2.3", { [MORPH_MATRIX]: payload })

    expect(failing(withCell(MORPH_MATRIX, "matrix", 7, lighter))).toEqual({
      found: "98.0%, 8 of 8 rows",
      problem: "The weights total 98.0%.",
    })
    expect(failing(withCell(MORPH_MATRIX, "matrix", 2, two))).toEqual({
      found: "100.0%, 7 of 8 rows",
      problem: "Add options: MR-03.",
    })
    expect(
      failing(
        changed(MORPH_MATRIX, "matrix", (row, index) =>
          index === 2
            ? { ...row, ...two }
            : index === 7
              ? { ...row, ...lighter }
              : row
        )
      ).problem
    ).toBe("The weights total 98.0%. Add options: MR-03.")
  })

  it("G-2.6 names each organ that is not frozen, five at most", () => {
    expect(
      run("G-2.6", {
        [ORGANS]: withCell(ORGANS, "organs", 4, { frozen: "No" }),
      })
    ).toEqual({ found: "7 of 8", problem: "Not frozen: ORG-05." })
    expect(
      run("G-2.6", {
        [ORGANS]: changed(ORGANS, "organs", (row) => ({
          ...row,
          frozen: "No",
        })),
      }).problem
    ).toBe("Not frozen: ORG-01, ORG-02, ORG-03, ORG-04, ORG-05 and 3 more.")
    expect(run("G-2.6", { [ORGANS]: { organs: [] } }).problem).toBe(
      "No organs are filled in yet."
    )
  })

  it("are what each role signs for", () => {
    expect(gateOf("02B").signsFor).toEqual({
      PL: "Completeness and cycle plan",
      DE: "Transformation, functions, solutions and concept",
      AN: "Believe matrix, Pugh matrix and risks",
    })
  })
})
