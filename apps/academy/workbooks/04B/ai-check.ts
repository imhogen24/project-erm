import {
  type AppFinding,
  type CandidateSuggestion,
  type CheckKind,
  type FurtherCheckResult,
  type ScreenAiCheck,
  type SentAnswers,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { isAtKindPlace, type KindPlaces } from "@/lib/ai-kind-places"
import { namedProblem } from "@/lib/named-problem"
import {
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  SOURCE_LOG,
} from "@/lib/tool-id"
import { unansweredQuestions } from "@/lib/unanswered-questions"

import { objectives } from "./plan-tables"
import { limitations, sources } from "./source-tables"

// The AI helper's rules for P2.1 Investigation Plan and P2.2 Source & Gap Log. Pure
// functions: never imports server/.

export const NOT_TRACED = "not_traced"

export const ESTIMATE_AS_FACT = "estimate_as_fact"

export const NOT_PROVEN = "not_proven"

// Tables of 04A.
const QUESTIONS = "questions"

const GAPS = "gaps"

const MEASURED = "Measured Fact"

// What a limitation nobody measured may be called instead.
const NOT_MEASURED: readonly string[] = ["Stakeholder Est.", "Known Gap"]

const THIS_PHASE = "P2"

const kinds = {
  [NOT_TRACED]: {
    name: "Not traced",
    fallback: "Give each question of this phase an objective.",
    noteOnly: true,
  },
  [ESTIMATE_AS_FACT]: {
    name: "Estimate as a fact",
    fallback:
      "Nobody measured this. Choose another evidence class, or measure it.",
  },
  [NOT_PROVEN]: {
    name: "Not proven",
    fallback: "The record itself says that it is not verified. Check it again.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

const rowOf = (sent: SentAnswers, { tableKey, rowId }: CandidateSuggestion) =>
  sent.screen.tables[tableKey]?.find(({ key }) => key === rowId)

function questionFindings({ screen, otherScreens }: SentAnswers): AppFinding[] {
  const asked = otherScreens[RESEARCH_AIMS]?.tables[QUESTIONS] ?? []

  const named = unansweredQuestions(
    asked.map(({ key, cells }) => ({
      id: key,
      question: cells.question ?? "",
      downstream: cells.downstream ?? "",
    })),
    (screen.tables[objectives.field.key] ?? []).map(
      ({ cells }) => cells.answers ?? ""
    ),
    THIS_PHASE
  )

  const { problem } = namedProblem("No objective answers", named)

  return problem
    ? [
        {
          kind: NOT_TRACED,
          tableKey: objectives.field.key,
          findingKey: "unanswered_questions",
          named,
          reason: problem,
        },
      ]
    : []
}

const wordsIn = (text: string): string[] =>
  text.match(/[\p{L}\p{N}°%µΩ]+/gu) ?? []

// A unit nobody on the team wrote is not put in their sheet, as in a column of units.
function bringsOwnWords(
  { cells, held }: CandidateSuggestion,
  { screen, otherScreens }: SentAnswers
): boolean {
  const known = new Set(
    [screen, ...Object.values(otherScreens)].flatMap(({ tables }) =>
      Object.values(tables).flatMap((rows) =>
        rows.flatMap((row) => Object.values(row.cells).flatMap(wordsIn))
      )
    )
  )

  return wordsIn(cells.parameter ?? "").some(
    (word) => !known.has(word) && !wordsIn(held.parameter ?? "").includes(word)
  )
}

const planPlaces: KindPlaces = {
  vague_word: { table: objectives.field.key, cells: ["objective"] },
  missing_unit: { table: objectives.field.key, cells: ["parameter"] },
  does_not_fit_source: { table: objectives.field.key, cells: ["answers"] },
}

export const planAiCheck: ScreenAiCheck = {
  toolId: INVESTIGATION_PLAN,
  sentText:
    "The investigation objectives, and the research questions with their phases and the gaps of P1, are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: RESEARCH_AIMS,
      // The phases say which questions must have an objective here.
      tables: { [QUESTIONS]: ["id", "question", "downstream"] },
    },
    {
      toolId: PROBLEM_FILTER,
      tables: { [GAPS]: ["id", "description"] },
    },
  ],
  tables: {
    [objectives.field.key]: {
      sent: ["id", "objective", "answers", "parameter", "frequency"],
      editable: ["objective", "answers", "parameter"],
      rowLinks: {
        answers: [
          {
            toolId: RESEARCH_AIMS,
            table: QUESTIONS,
            multiple: true,
          },
          { toolId: PROBLEM_FILTER, table: GAPS, multiple: true },
        ],
      },
    },
  },
  kinds: ["vague_word", "missing_unit", "does_not_fit_source"],
  instructions: `Check each row of objectives against the research questions and gaps in context:
- vague_word (cell objective): a word nobody can measure, such as good, fast or suitable.
- missing_unit (cell parameter): something to measure is named without its unit. Give a new value only when the unit is written in what is sent. Otherwise write a note.
- does_not_fit_source (cell answers): the linked question or gap is about something else than the objective. If other questions or gaps in context fit, propose their IDs, separated by commas.

You may propose a change only for objective, answers and parameter. Never change id or frequency.`,
  appFindings: questionFindings,
  checkSuggestion(suggestion, { sent }) {
    if (!isAtKindPlace(suggestion, planPlaces)) {
      return "drop"
    }

    return suggestion.kind === "missing_unit" &&
      suggestion.mode === "change" &&
      bringsOwnWords(suggestion, sent)
      ? "note"
      : "keep"
  },
}

const logPlaces: KindPlaces = {
  vague_word: { table: limitations.field.key, cells: ["description"] },
  [ESTIMATE_AS_FACT]: {
    table: limitations.field.key,
    cells: ["evidence", "description"],
  },
  [NOT_PROVEN]: {
    table: sources.field.key,
    cells: ["title", "revision", "relevance", "verified"],
  },
}

// Each goes once the student corrects the row, in whichever of these cells.
const logRestsOn = {
  [ESTIMATE_AS_FACT]: { row: ["evidence", "description"] },
  [NOT_PROVEN]: { row: ["verified", "title", "revision", "relevance"] },
}

// Only a measured fact may be called something less, and nothing ever becomes one.
function classCheck(
  { kind, cells }: CandidateSuggestion,
  present: string | undefined
): FurtherCheckResult {
  const isAllowed =
    kind === ESTIMATE_AS_FACT &&
    present === MEASURED &&
    Object.keys(cells).length === 1 &&
    NOT_MEASURED.includes(cells.evidence ?? "")

  return isAllowed ? "keep" : "note"
}

export const sourceLogAiCheck: ScreenAiCheck = {
  toolId: SOURCE_LOG,
  sentText:
    "The sources with their origins and the limitations, without owners, are sent to Anthropic, an AI service.",
  tables: {
    [sources.field.key]: {
      sent: [
        "id",
        "title",
        "origin",
        "revision",
        "relevance",
        "verified",
        "usable",
      ],
      editable: [],
    },
    [limitations.field.key]: {
      sent: ["id", "description", "evidence", "impact", "mitigation"],
      editable: ["description", "evidence"],
    },
  },
  restsOn: logRestsOn,
  kinds: ["vague_word", ESTIMATE_AS_FACT, NOT_PROVEN],
  instructions: `Check the sources and the limitations:
- vague_word (on limitations, cell description): a word nobody can measure, such as cheap, strong or often.
- estimate_as_fact (on limitations, cell evidence): the class is Measured Fact, and the text tells what somebody said, guessed or did not weigh. Propose Stakeholder Est. or Known Gap. Never propose Measured Fact.
- not_proven (on sources, cell title, revision or relevance): Verified? is Yes, and the title, the revision or the relevance says that it is not, or the record has no date. Always write a note.

You may propose a change only for description and evidence of limitations. Never change anything in sources.`,
  checkSuggestion(suggestion, { sent }) {
    const row = rowOf(sent, suggestion)

    if (
      suggestion.mode === "change" &&
      suggestion.tableKey === limitations.field.key &&
      "evidence" in suggestion.cells
    ) {
      return classCheck(suggestion, row?.cells.evidence)
    }

    if (!isAtKindPlace(suggestion, logPlaces, logRestsOn)) {
      return "drop"
    }

    if (suggestion.kind === ESTIMATE_AS_FACT) {
      // A new text would leave the class as it is, so the note says it.
      const stays = suggestion.mode === "change" ? "note" : "keep"

      return row?.cells.evidence === MEASURED ? stays : "drop"
    }

    return suggestion.kind === NOT_PROVEN && row?.cells.verified !== "Yes"
      ? "drop"
      : "keep"
  },
}

export const aiCheck: WorkbookAiCheck = {
  kinds,
  screens: {
    [INVESTIGATION_PLAN]: planAiCheck,
    [SOURCE_LOG]: sourceLogAiCheck,
  },
}
