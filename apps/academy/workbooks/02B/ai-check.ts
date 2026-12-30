import { picksOf } from "@imhogen/engine/fields/multi-pick"

import {
  textsHeld,
  type AnsweredSuggestion,
  type CandidateSuggestion,
  type FurtherCheckResult,
  type ScreenAiCheck,
  type SentAnswers,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { plainText } from "@/lib/ai-suggestions-shown"
import { LEAST_OPTIONS, VERB_NOUN_OK, verbNounOf } from "@/lib/concept-work"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"

import { choiceCheck, conceptKinds, synthesisCheck } from "./concepts-ai"

import { organsAiCheck, organsKinds } from "./organs-ai"

// What the AI looks for in Concept Synthesis. Each screen has rules of its own.

const MOST_EVOKED_ADDITIONS = 5

const MOST_MATRIX_OPTIONS = 4

const kinds = {
  ...conceptKinds,
  not_a_function: {
    name: "Not a function",
    fallback: "Say what must be done, with a verb and a noun.",
  },
  missing_evoked: {
    name: "Missing evoked function",
    fallback: "A chosen solution makes this function necessary.",
  },
  another_way: {
    name: "Another way",
    fallback: "This is another way to do the same function.",
  },
  same_way_twice: {
    name: "Same way twice",
    fallback: "These two work in the same way. Replace one of them.",
    noteOnly: true,
  },
  wrong_function: {
    name: "Does not do this function",
    fallback: "This does not do the function of its row. Check it.",
    noteOnly: true,
  },
} satisfies WorkbookAiCheck["kinds"]

const isVerbNoun = (name: string | undefined) =>
  verbNounOf(name ?? "") === VERB_NOUN_OK

// The one cell a suggestion is about.
const isAbout = (
  { held, secondRowId }: CandidateSuggestion,
  column: string
): boolean => {
  const about = Object.keys(held)

  return secondRowId === null && about.length === 1 && about[0] === column
}

function checkFunctions(suggestion: CandidateSuggestion): FurtherCheckResult {
  const { kind, mode, cells, held } = suggestion

  switch (kind) {
    case "not_a_function":
      if (!isAbout(suggestion, "name")) {
        return "drop"
      }

      return mode === "change" && !isVerbNoun(cells.name) ? "note" : "keep"
    case "missing_number":
      // A target with a digit is a measured number, or a grade such as IP54.
      return isAbout(suggestion, "target") &&
        held.target !== "" &&
        !/\d/.test(held.target ?? "")
        ? "keep"
        : "drop"
    default:
      return isVerbNoun(cells.name) ? "keep" : "drop"
  }
}

const practiceOnFunctions = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  ["functions", "evokedFunctions"].flatMap((table) =>
    (screen.tables[table] ?? []).flatMap(({ key, cells: { target = "" } }) =>
      target.toLowerCase() === "instant"
        ? [
            {
              kind: "missing_number",
              mode: "note" as const,
              table,
              row: key,
              secondRow: null,
              cells: [{ cell: "target", value: null }],
              why: "",
              quote: target,
            },
          ]
        : []
    )
  )

const functionStructure: ScreenAiCheck = {
  toolId: FUNCTION_STRUCTURE,
  sentText:
    "The functions, evoked functions, transformation stages and morph matrix options are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: TRANSFORMATION,
      tables: { stages: ["id", "name", "activity", "principle"] },
    },
    { toolId: MORPH_MATRIX, tables: { matrix: ["id", "name", "options"] } },
  ],
  tables: {
    functions: {
      sent: [
        "id",
        "name",
        "parameter",
        "unit",
        "target",
        "stages",
        "operators",
      ],
      editable: ["name"],
    },
    evokedFunctions: {
      sent: [
        "id",
        "name",
        "parents",
        "category",
        "parameter",
        "unit",
        "target",
        "organNeed",
      ],
      editable: ["name"],
    },
  },
  additions: [
    {
      to: "table",
      kind: "missing_evoked",
      table: "evokedFunctions",
      columns: ["name", "parents", "category", "parameter", "organNeed"],
      firstColumn: "name",
      parents: { column: "parents", table: "functions", nameColumn: "name" },
      most: MOST_EVOKED_ADDITIONS,
    },
  ],
  kinds: ["not_a_function", "missing_number", "missing_evoked"],
  instructions: `Review the team's Function Structure (functions and evokedFunctions):
- not_a_function (on functions.name or evokedFunctions.name): flag a name that names a part or property (such as "Grater Drum") instead of what must be done. Propose a verb + noun replacement as a change of name.
- missing_number (on functions.target or evokedFunctions.target): always a note. Flag a target that uses words where a measured value belongs (such as "Instant"). Never flag a rating or grade such as IP54, and never suggest a number or unit.
- missing_evoked (addition to evokedFunctions): propose an evoked function made necessary by an existing function or a morph matrix option that is not listed yet. Fill name (Verb + Noun), parents (comma-separated existing FIDs such as "FID-13, FID-14"), category, parameter and organNeed. Never fill unit or target. Suggest at most 5 new evoked functions.
- Never suggest a new main function, a unit, a target, or removing any row.`,
  checkSuggestion: checkFunctions,
  practice: practiceOnFunctions,
}

// The texts another way may rest on: the row's name, and its functions on P3b.
function textsOfRow(sent: SentAnswers, rowId: string | null): string[] {
  const row = sent.screen.tables.matrix?.find(({ key }) => key === rowId)
  const linked = new Set(picksOf(row?.cells.functions))

  const functions =
    sent.otherScreens[FUNCTION_STRUCTURE]?.tables.functions ?? []

  return [
    row?.cells.name ?? "",
    ...functions
      .filter(({ key }) => linked.has(key))
      .flatMap(({ cells }) =>
        Object.entries(cells).flatMap(([column, value]) =>
          column === "id" ? [] : [value]
        )
      ),
  ]
}

function checkMatrix(
  suggestion: CandidateSuggestion,
  { sent }: { sent: SentAnswers }
): FurtherCheckResult {
  const { kind, rowId, held, quote } = suggestion

  if (kind === "another_way") {
    const words = plainText(quote)

    return textsOfRow(sent, rowId).some((text) =>
      plainText(text).includes(words)
    )
      ? "keep"
      : "drop"
  }

  const named = isAbout(suggestion, "options") ? textsHeld(held.options) : []

  return named.length === (kind === "same_way_twice" ? 2 : 1) ? "keep" : "drop"
}

const practiceOnMatrix = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables.matrix ?? []).flatMap(
    ({ key, cells: { name = "" }, items }) =>
      name !== "" && (items?.options?.length ?? 0) < LEAST_OPTIONS
        ? [
            {
              kind: "another_way",
              mode: "addition" as const,
              table: "matrix",
              row: key,
              secondRow: null,
              cells: [{ cell: "options", value: `Practice way to ${name}` }],
              why: "",
              quote: name,
            },
          ]
        : []
  )

const morphMatrix: ScreenAiCheck = {
  toolId: MORPH_MATRIX,
  sentText:
    "The morph matrix rows and options, and the functions and evoked functions, are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: FUNCTION_STRUCTURE,
      tables: {
        functions: ["id", "name", "parameter", "unit", "target"],
        evokedFunctions: ["id", "name", "parents"],
      },
    },
  ],
  tables: {
    // The weights are never sent.
    matrix: { sent: ["id", "functions", "name", "options"], editable: [] },
  },
  additions: [
    {
      to: "list",
      kind: "another_way",
      table: "matrix",
      column: "options",
      tracked: ["name", "functions"],
      fullAt: MOST_MATRIX_OPTIONS,
    },
  ],
  kinds: ["another_way", "same_way_twice", "wrong_function"],
  instructions: `Review the team's Morph Matrix (table matrix, whose column options is a list of ways to do the function of the row):
- another_way (addition to matrix.options): suggest a different working principle that performs the functions of that row.
  * Name a working principle and the part that does it, in at most 12 words.
  * Ways a small workshop can build count more than expensive ones.
  * Put rows with fewer than three options first.
  * Never suggest an option for a row that already has four options.
  * Quote must come from the name of that row or from a function linked to it.
- same_way_twice (note on matrix.options): flag two options in one row that work by the same principle in other words. Give cells one entry for options with the exact text of each.
- wrong_function (note on matrix.options): flag an option that does not perform the function of its row. Give cells one entry for options with its exact text.
- Never say which option is best. Never suggest a weight, a new row, changing an existing option, or removing anything.`,
  checkSuggestion: checkMatrix,
  practice: practiceOnMatrix,
}

export const aiCheck: WorkbookAiCheck = {
  kinds: { ...kinds, ...organsKinds },
  screens: {
    [FUNCTION_STRUCTURE]: functionStructure,
    [MORPH_MATRIX]: morphMatrix,
    [synthesisCheck.toolId]: synthesisCheck,
    [choiceCheck.toolId]: choiceCheck,
    [organsAiCheck.toolId]: organsAiCheck,
  },
}
