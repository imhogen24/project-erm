import {
  filledItems,
  listItems,
  partIsBlank,
  textPartOf,
} from "@imhogen/engine/fields/list-cell"
import { joinPicks, picksOf } from "@imhogen/engine/fields/multi-pick"

import {
  LEAST_OPTIONS,
  optionParts,
  VERB_NOUN_OK,
  verbNounOf,
} from "@/lib/concept-work"
import { tableOf } from "@/lib/gate"
import { plainText, sameWords, screenTextIn } from "@/lib/screen-ai/suggestions"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"

import type { CandidateSuggestion, ScreenRules } from "./rules"

// Rules for workbook 02B (Concept Synthesis) AI helpers. Each screen has its own rules
// object so later screens (such as P4.2 Concept Synthesis and P4.3 Believe & Pugh) can
// be added to `workbook02BRules` without rewriting existing screens.

const MOST_EVOKED_ADDITIONS = 5

const MOST_MATRIX_OPTIONS = 4

// --- 02B-P3b Function Structure ---

export const functionStructureRules: ScreenRules = {
  toolId: FUNCTION_STRUCTURE,
  whatIsSent:
    "The functions, evoked functions, transformation stages and morph matrix options are sent to Anthropic, an AI service.",
  send: [
    {
      table: "functions",
      columns: [
        "id",
        "name",
        "parameter",
        "unit",
        "target",
        "stages",
        "operators",
      ],
    },
    {
      table: "evokedFunctions",
      columns: [
        "id",
        "name",
        "parents",
        "category",
        "parameter",
        "unit",
        "target",
        "organNeed",
      ],
    },
  ],
  alsoRead: [
    {
      toolId: TRANSFORMATION,
      send: [
        { table: "stages", columns: ["id", "name", "activity", "principle"] },
      ],
    },
    {
      toolId: MORPH_MATRIX,
      send: [{ table: "matrix", columns: ["id", "name", "options"] }],
    },
  ],
  changeable: [
    { table: "functions", column: "name" },
    { table: "evokedFunctions", column: "name" },
  ],
  additions: [
    {
      target: "table",
      table: "evokedFunctions",
      columns: ["name", "parents", "category", "parameter", "organNeed"],
      firstColumn: "name",
      trackParents: {
        column: "parents",
        parentTable: "functions",
        parentNameColumn: "name",
      },
    },
  ],
  kinds: {
    not_a_function: {
      label: "Not a function",
      fallbackWhy: "Say what must be done, with a verb and a noun.",
      allowedSorts: ["change", "note"],
    },
    missing_number: {
      label: "Missing number",
      fallbackWhy: "Enter a measured number instead of words.",
      allowedSorts: ["note"],
      downgradeChangeToNote: true,
    },
    missing_evoked: {
      label: "Missing evoked function",
      fallbackWhy: "A chosen solution makes this function necessary.",
      allowedSorts: ["addition"],
    },
  },
  instructions: `Review the team's Function Structure (functions and evokedFunctions):
- not_a_function (on functions.name or evokedFunctions.name): flag a name that names a part or property (such as "Grater Drum") instead of what must be done. Propose a verb + noun replacement as a change (cells: [{ key: "name", value: "..." }]).
- missing_number (on functions.target or evokedFunctions.target): always a note (cells: null). Flag a target that uses words where a measured value belongs (such as "Instant"). Never flag a rating or grade such as IP54, and never suggest a number or unit.
- missing_evoked (addition to evokedFunctions, row: null, column: null): propose an evoked function made necessary by an existing function or a morph matrix option that is not listed yet. Fill name (Verb + Noun), parents (comma-separated existing FIDs such as "FID-13, FID-14"), category, parameter and organNeed. Never fill unit or target. Suggest at most 5 new evoked functions.
- Never suggest a new main function, a unit, a target, or removing any row.`,
  check(candidate, ctx): CandidateSuggestion | undefined {
    const { kind, tableKey, rowId, columnKey } = candidate

    if (kind === "not_a_function") {
      if (
        (tableKey !== "functions" && tableKey !== "evokedFunctions") ||
        columnKey !== "name" ||
        !rowId
      ) {
        return undefined
      }

      if (candidate.sort === "change") {
        const proposed = candidate.cells.name ?? ""

        // A changed name that does not pass verbNounOf becomes a note without the value.
        if (verbNounOf(proposed) !== VERB_NOUN_OK) {
          return {
            ...candidate,
            sort: "note",
            cells: {},
          }
        }
      }

      return candidate
    }

    if (kind === "missing_number") {
      if (
        (tableKey !== "functions" && tableKey !== "evokedFunctions") ||
        columnKey !== "target" ||
        !rowId
      ) {
        return undefined
      }

      const nowRow = tableOf(ctx.now, tableKey).find(
        (row) => screenTextIn(row, "id") === rowId
      )

      const currentTarget = nowRow ? screenTextIn(nowRow, "target") : ""

      // A measured number or grade/rating (such as IP54) contains a digit and is no
      // missing number.
      if (currentTarget === "" || /\d/.test(currentTarget)) {
        return undefined
      }

      return { ...candidate, sort: "note", cells: {} }
    }

    if (kind === "missing_evoked") {
      if (
        candidate.sort !== "addition" ||
        tableKey !== "evokedFunctions" ||
        rowId !== null
      ) {
        return undefined
      }

      const name = candidate.cells.name ?? ""

      if (verbNounOf(name) !== VERB_NOUN_OK) {
        return undefined
      }

      const parents = [...new Set(picksOf(candidate.cells.parents ?? ""))]

      if (parents.length === 0) {
        return undefined
      }

      const readFunctions = tableOf(ctx.read, "functions")
      const nowFunctions = tableOf(ctx.now, "functions")
      const held: Record<string, string> = {}

      for (const parentId of parents) {
        const readParent = readFunctions.find(
          (row) => screenTextIn(row, "id") === parentId
        )

        const nowParent = nowFunctions.find(
          (row) => screenTextIn(row, "id") === parentId
        )

        if (!readParent || !nowParent) {
          return undefined
        }

        held[parentId] = screenTextIn(readParent, "name")
      }

      return {
        ...candidate,
        cells: { ...candidate.cells, parents: joinPicks(parents) },
        held,
      }
    }

    return undefined
  },
  postCheck(kept) {
    let evokedAdditions = 0

    return kept.filter((each) => {
      if (each.sort === "addition" && each.tableKey === "evokedFunctions") {
        evokedAdditions += 1

        return evokedAdditions <= MOST_EVOKED_ADDITIONS
      }

      return true
    })
  },
  practice(sent) {
    const suggestions: {
      sort: "note"
      kind: string
      table: string
      row: string
      column: string
      cells: null
      options: null
      why: string
      quote: string
    }[] = []

    for (const table of ["functions", "evokedFunctions"] as const) {
      for (const row of sent.tables[table] ?? []) {
        const target = row.cells.target ?? ""

        if (target.trim().toLowerCase() === "instant" && row.id !== "") {
          suggestions.push({
            sort: "note",
            kind: "missing_number",
            table,
            row: row.id,
            column: "target",
            cells: null,
            options: null,
            why: "Enter a measured number instead of words.",
            quote: target,
          })
        }
      }
    }

    return { suggestions }
  },
}

// --- 02B-P4.1 Morph Matrix ---

export const morphMatrixRules: ScreenRules = {
  toolId: MORPH_MATRIX,
  whatIsSent:
    "The morph matrix rows and options, and the functions and evoked functions, are sent to Anthropic, an AI service.",
  send: [
    {
      table: "matrix",
      columns: ["id", "functions", "name", "options"],
    },
  ],
  alsoRead: [
    {
      toolId: FUNCTION_STRUCTURE,
      send: [
        {
          table: "functions",
          columns: ["id", "name", "parameter", "unit", "target"],
        },
        {
          table: "evokedFunctions",
          columns: ["id", "name", "parents"],
        },
      ],
    },
  ],
  changeable: [],
  additions: [
    {
      target: "list",
      table: "matrix",
      column: "options",
      part: "solution",
      trackColumns: ["name", "functions"],
    },
  ],
  kinds: {
    another_way: {
      label: "Another way",
      fallbackWhy: "This is another way to do the same function.",
      allowedSorts: ["addition"],
    },
    same_way_twice: {
      label: "Same way twice",
      fallbackWhy: "These two work in the same way. Replace one of them.",
      allowedSorts: ["note"],
    },
    wrong_function: {
      label: "Does not do this function",
      fallbackWhy: "This does not do the function of its row. Check it.",
      allowedSorts: ["note"],
    },
  },
  instructions: `Review the team's Morph Matrix (table: matrix, list column: options, item key: solution):
- another_way (addition to matrix.options, cells: [{ key: "solution", value: "..." }]): suggest a different working principle that performs the functions of that row.
  * Name a working principle and the part that does it, in at most 12 words.
  * Ways a small workshop can build count more than expensive ones.
  * Put rows with fewer than three options first.
  * Never suggest an option for a row that already has four options.
  * Quote must come from the name of that row or from a function linked to it.
- same_way_twice (note on matrix.options, cells: null): flag two options in one row that work by the same principle in other words. Put both exact option texts in options: [option1, option2].
- wrong_function (note on matrix.options, cells: null): flag an option that does not perform the function of its row. Put its exact option text in options: [option].
- Never say which option is best. Never suggest a weight, a new row, changing an existing option, or removing anything.`,
  check(candidate, ctx): CandidateSuggestion | undefined {
    const { kind, tableKey, rowId, columnKey } = candidate

    if (tableKey !== "matrix" || columnKey !== "options" || !rowId) {
      return undefined
    }

    const readRow = tableOf(ctx.read, "matrix").find(
      (row) => screenTextIn(row, "id") === rowId
    )

    const nowRow = tableOf(ctx.now, "matrix").find(
      (row) => screenTextIn(row, "id") === rowId
    )

    if (!readRow || !nowRow) {
      return undefined
    }

    const items = listItems.parse(nowRow.options)

    const filledTexts = items
      .map((item) => textPartOf(item, "solution").trim())
      .filter((solution) => !partIsBlank(solution))

    if (kind === "another_way") {
      if (candidate.sort !== "addition") {
        return undefined
      }

      const filledCount = filledItems({ fields: optionParts }, items)

      const pendingCount = ctx.before.filter(
        (other) =>
          other.state === "pending" &&
          other.sort === "addition" &&
          other.tableKey === "matrix" &&
          other.rowId === rowId &&
          other.columnKey === "options"
      ).length

      if (filledCount + pendingCount >= MOST_MATRIX_OPTIONS) {
        return undefined
      }

      // Quote must come from the name of this row, or from a function linked to it.
      const needle = plainText(candidate.quote)
      const allowedSources: string[] = [screenTextIn(readRow, "name")]
      const linkedFids = new Set(picksOf(screenTextIn(readRow, "functions")))

      const sentFunctions =
        ctx.material.otherTables[FUNCTION_STRUCTURE]?.functions ?? []

      for (const fn of sentFunctions) {
        if (linkedFids.has(fn.id)) {
          allowedSources.push(
            ...Object.entries(fn.cells).flatMap(([key, value]) =>
              key === "id" ? [] : [value]
            )
          )
        }
      }

      const quoteFromRowOrLinked = allowedSources.some((source) =>
        plainText(source).includes(needle)
      )

      if (!quoteFromRowOrLinked) {
        return undefined
      }

      return candidate
    }

    if (kind === "same_way_twice") {
      if (candidate.sort !== "note" || !candidate.optionTexts) {
        return undefined
      }

      const matchedIndices: number[] = []
      const matchedTexts: string[] = []

      for (const wanted of candidate.optionTexts) {
        const index = filledTexts.findIndex((text) => sameWords(text, wanted))

        if (index < 0 || matchedIndices.includes(index)) {
          return undefined
        }

        matchedIndices.push(index)
        matchedTexts.push(filledTexts[index]!)
      }

      if (matchedTexts.length !== 2) {
        return undefined
      }

      return { ...candidate, optionTexts: matchedTexts }
    }

    if (kind === "wrong_function") {
      if (candidate.sort !== "note") {
        return undefined
      }

      const wantedList =
        candidate.optionTexts && candidate.optionTexts.length > 0
          ? candidate.optionTexts
          : [candidate.quote]

      if (wantedList.length !== 1) {
        return undefined
      }

      const found = filledTexts.find((text) => sameWords(text, wantedList[0]!))

      if (!found) {
        return undefined
      }

      return { ...candidate, optionTexts: [found] }
    }

    return undefined
  },
  practice(sent) {
    const suggestions = (sent.tables.matrix ?? [])
      .filter(
        (row) =>
          row.id !== "" &&
          (row.cells.name ?? "") !== "" &&
          (row.listItems.options?.length ?? 0) < LEAST_OPTIONS
      )
      .map((row) => ({
        sort: "addition" as const,
        kind: "another_way",
        table: "matrix",
        row: row.id,
        column: "options",
        cells: [
          { key: "solution", value: `Practice way to ${row.cells.name}` },
        ],
        options: null,
        why: "This is another way to do the same function.",
        quote: row.cells.name!,
      }))

    return { suggestions }
  },
}

export const workbook02BRules: readonly ScreenRules[] = [
  functionStructureRules,
  morphMatrixRules,
]
