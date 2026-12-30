import type {
  CandidateSuggestion,
  FurtherCheckResult,
  ScreenAiCheck,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"

import {
  cellsNamedBy,
  DESIGN_IN_SCOPE,
  isInPlace,
  scopeKinds,
  WORDING_KINDS,
  wordingOn,
  type PlacesByKind,
} from "../scope-ai"

// AI-01, the framing critic, for P1.1 Problem & Bias Filter, P1.2 Stakeholder & Context and
// P1.3 Aims, Questions & Hypotheses: a problem and not a solution, a scope without a
// design, and questions an experiment can answer. What the checks of the phase and the
// screens show already, such as a problem with no objective, is not repeated.

export const CANNOT_BE_TESTED = "cannot_be_tested"

const SOLUTION_NOT_PROBLEM = "solution_not_problem"

const DOES_NOT_FIT_SOURCE = "does_not_fit_source"

const wordingInstructions = `- vague_word: unmeasurable words such as strong, fast, cheap, efficient.
- missing_number: something measurable without a value or a range.
- missing_unit: a number without its unit.`

const PROBLEMS = "problems"

const problemPlaces: PlacesByKind = {
  ...wordingOn({
    [PROBLEMS]: ["symptom", "need", "solution", "evidenceGap"],
    gaps: ["description", "evidenceType", "risk"],
  }),
  // The solution too, as it may move there from the symptom or the need.
  [SOLUTION_NOT_PROBLEM]: { [PROBLEMS]: ["symptom", "need", "solution"] },
}

const wordsOf = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

// The cell asks for "A solution, or None".
const holdsSolution = (text: string) =>
  wordsOf(text).length > 0 && wordsOf(text).join(" ") !== "none"

// A solution only moves there from the symptom or the need, and never over another one.
function isMovedSolution(
  { rowId, cells }: CandidateSuggestion,
  { screen }: SentAnswers
): boolean {
  const row = screen.tables[PROBLEMS]?.find(({ key }) => key === rowId)
  const { symptom = "", need = "", solution = "" } = row?.cells ?? {}
  const known = new Set([...wordsOf(symptom), ...wordsOf(need)])
  const moved = wordsOf(cells.solution ?? "")

  return (
    !holdsSolution(solution) &&
    moved.length > 0 &&
    moved.every((word) => known.has(word))
  )
}

function checkProblems(
  suggestion: CandidateSuggestion,
  { sent }: { sent: SentAnswers }
): FurtherCheckResult {
  const { kind, mode, cells } = suggestion

  // A solution is where it belongs in the column for it.
  const isAtSolutionAlone =
    mode === "note" &&
    kind === SOLUTION_NOT_PROBLEM &&
    cellsNamedBy(suggestion).every((cell) => cell === "solution")

  if (!isInPlace(problemPlaces, suggestion) || isAtSolutionAlone) {
    return "drop"
  }

  return cells.solution !== undefined && !isMovedSolution(suggestion, sent)
    ? "note"
    : "keep"
}

const problemCheck: ScreenAiCheck = {
  toolId: PROBLEM_FILTER,
  tables: {
    [PROBLEMS]: {
      sent: ["id", "symptom", "need", "solution", "evidenceGap"],
      editable: ["symptom", "need", "solution", "evidenceGap"],
    },
    gaps: {
      sent: ["id", "problems", "description", "evidenceType", "risk"],
      editable: ["description"],
      rowLinks: { problems: [{ table: PROBLEMS, multiple: true }] },
    },
  },
  kinds: [...WORDING_KINDS, SOLUTION_NOT_PROBLEM],
  instructions: `Check the problems of a research project and its gaps in knowledge:
${wordingInstructions}
- ${SOLUTION_NOT_PROBLEM} (on problems, cell symptom or need): a device, a brand or a method is named where the problem or the need belongs. Propose the same text without it. Where Premature Solution is empty or None, the same suggestion may also fill solution with the very words you take out. Where it holds a solution already, leave it alone. A solution named in Premature Solution is in its right place.

You may propose a change only for symptom, need, solution and evidenceGap of a problem and for description of a gap.`,
  sentText:
    "The problems and the knowledge gaps of this screen are sent to Anthropic, an AI service.",
  checkSuggestion: checkProblems,
}

const contextPlaces: PlacesByKind = {
  ...wordingOn({
    boundaries: ["category", "included", "excluded", "constraint"],
  }),
  [DESIGN_IN_SCOPE]: { boundaries: ["included"] },
}

const contextCheck: ScreenAiCheck = {
  toolId: STAKEHOLDER_CONTEXT,
  tables: {
    boundaries: {
      sent: ["id", "category", "included", "excluded", "constraint"],
      editable: ["included", "excluded"],
    },
  },
  kinds: [...WORDING_KINDS, DESIGN_IN_SCOPE],
  instructions: `Check what a research project covers and what it leaves out:
${wordingInstructions}
- ${DESIGN_IN_SCOPE} (on boundaries, cell included): the team plans to design a machine or a whole plant inside this research. A small rig for the experiments and a sizing basis are part of research. Do not flag them.

You may propose a change only for included and excluded.`,
  sentText:
    "The scope boundaries of this screen are sent to Anthropic, an AI service. The stakeholders are not.",
  checkSuggestion: (suggestion) =>
    isInPlace(contextPlaces, suggestion) ? "keep" : "drop",
}

const aimsPlaces: PlacesByKind = {
  ...wordingOn({
    "": ["aim"],
    objectives: ["statement", "criterion", "method", "metric"],
    questions: ["question", "hypothesis", "independent", "dependent"],
  }),
  [SOLUTION_NOT_PROBLEM]: { "": ["aim"] },
  [CANNOT_BE_TESTED]: {
    questions: ["question", "hypothesis", "independent", "dependent"],
  },
  [DOES_NOT_FIT_SOURCE]: {
    objectives: ["problems"],
    questions: ["objectives"],
  },
}

const aimsCheck: ScreenAiCheck = {
  toolId: RESEARCH_AIMS,
  otherScreens: [
    {
      toolId: PROBLEM_FILTER,
      tables: { [PROBLEMS]: ["id", "symptom", "need"] },
    },
  ],
  fields: { sent: ["aim"], editable: ["aim"] },
  tables: {
    objectives: {
      sent: ["id", "problems", "statement", "criterion", "method", "metric"],
      editable: ["problems", "statement", "criterion"],
      rowLinks: {
        problems: [{ toolId: PROBLEM_FILTER, table: PROBLEMS, multiple: true }],
      },
    },
    questions: {
      sent: [
        "id",
        "objectives",
        "question",
        "hypothesis",
        "independent",
        "dependent",
      ],
      editable: [
        "objectives",
        "question",
        "hypothesis",
        "independent",
        "dependent",
      ],
      rowLinks: { objectives: [{ table: "objectives", multiple: true }] },
    },
  },
  kinds: [
    ...WORDING_KINDS,
    SOLUTION_NOT_PROBLEM,
    CANNOT_BE_TESTED,
    DOES_NOT_FIT_SOURCE,
  ],
  instructions: `Check the aim, the objectives and the research questions against the problems in <context>:
${wordingInstructions}
- ${SOLUTION_NOT_PROBLEM} (on the field aim): a device, a brand or a method is named where the need belongs. A device whose behaviour is what the research studies is no solution.
- ${CANNOT_BE_TESTED} (on questions, cell question, hypothesis, independent or dependent): no measurement could show that it is wrong, or it names no variable.
- ${DOES_NOT_FIT_SOURCE} (on objectives, cell problems, or questions, cell objectives): the objective is about another problem than the linked one, or the question about another objective. If another row matches, propose its ID as a change. Quote the words that show it.

You may propose a change only for aim, for problems, statement and criterion of an objective, and for objectives, question, hypothesis, independent and dependent of a question. The app already shows a problem without an objective, an objective without a question and an empty link. Never point these out.`,
  sentText:
    "This screen and the problems of Problem & Bias Filter are sent to Anthropic, an AI service.",
  checkSuggestion: (suggestion) =>
    isInPlace(aimsPlaces, suggestion) ? "keep" : "drop",
}

export const aiCheck: WorkbookAiCheck = {
  kinds: {
    ...scopeKinds,
    [CANNOT_BE_TESTED]: {
      name: "Cannot be tested",
      fallback: "Say what changes, what is measured and by how much.",
    },
  },
  screens: {
    [PROBLEM_FILTER]: problemCheck,
    [STAKEHOLDER_CONTEXT]: contextCheck,
    [RESEARCH_AIMS]: aimsCheck,
  },
}
