import { inWords } from "@imhogen/engine/fields/item-grid"
import { picksOf } from "@imhogen/engine/fields/multi-pick"

import {
  secondRowKey,
  type AnsweredSuggestion,
  type AppFinding,
  type CandidateSuggestion,
  type CheckKind,
  type FurtherCheckResult,
  type ScreenAiCheck,
  type SentAnswers,
  type SentGridRow,
} from "@/lib/ai-check"
import {
  averageOf,
  believeRowsOf,
  meaningOf,
  NEEDS_EVIDENCE,
  scoreBelow,
} from "@/lib/concept-choice"
import { rounded } from "@/lib/project-limits"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS, MASTER_SPEC } from "@/lib/tool-id"
import { hasWholeWord } from "@/lib/whole-words"

import { OPEN } from "./concept-lists"

// What the AI questions on Concept Synthesis (P4.2) and Believe & Pugh (P4.3). It only
// leaves notes: it is never told of a result, a total, a weight or a cost, and no cell of
// either screen may be changed.

const DO_NOT_WORK_TOGETHER = "do_not_work_together"

const MAY_BREAK_FIXED = "may_break_fixed_spec"

const NOT_WHAT_WAS_CHOSEN = "not_what_was_chosen"

const NOTHING_TO_CHECK = "nothing_to_check"

const EVIDENCE_ELSEWHERE = "evidence_for_something_else"

const RISK_STILL_OPEN = "risk_still_open"

const SCORE_NOT_EXPLAINED = "score_not_explained"

const UNCERTAIN_CONCEPT = "uncertain_concept"

export const conceptKinds = {
  [DO_NOT_WORK_TOGETHER]: {
    name: "Do not work together",
    fallback: "These two solutions do not fit together. Check both.",
    noteOnly: true,
  },
  [MAY_BREAK_FIXED]: {
    name: "May break a Fixed spec",
    // It says nothing without the specification, so a refused Why drops the note.
    fallback: "",
    noteOnly: true,
  },
  [NOT_WHAT_WAS_CHOSEN]: {
    name: "Not what was chosen",
    fallback: "The chosen options do not say this.",
    noteOnly: true,
  },
  [NOTHING_TO_CHECK]: {
    name: "Nothing to check",
    fallback: "Name a test, a source, a price or a person who was asked.",
    noteOnly: true,
  },
  [EVIDENCE_ELSEWHERE]: {
    name: "Evidence for something else",
    fallback: "The evidence is about something this concept does not use.",
    noteOnly: true,
  },
  [RISK_STILL_OPEN]: {
    name: "Risk still open",
    fallback: "An open risk speaks against this confidence.",
    noteOnly: true,
  },
  [SCORE_NOT_EXPLAINED]: {
    name: "Score not explained",
    fallback: "Say why the highest and the lowest score differ.",
    noteOnly: true,
  },
  // Found by the app.
  [UNCERTAIN_CONCEPT]: { name: "Uncertain concept", fallback: "" },
} satisfies Readonly<Record<string, CheckKind>>

// The AI never says which concept is better.
const refusedWords = [
  "win",
  "wins",
  "winner",
  "best",
  "better",
  "choose",
  "recommend",
]

const LEAST_DIFFERENCE = 2

const PROMISING = 0.6

const VIABLE = 0.4

const TEXTS = ["name", "strength", "risk"]

const conceptsIn = ({ screen, otherScreens }: SentAnswers) =>
  screen.tables.concepts ??
  otherScreens[CONCEPT_SYNTHESIS]?.tables.concepts ??
  []

// Whether a Why names a concept other than that of the note, by its ID or its name. The ID
// of a risk, such as RSK-C4, names none.
function namesOtherConcept(
  why: string,
  {
    tableKey,
    rowId,
    itemId,
  }: Pick<CandidateSuggestion, "tableKey" | "rowId" | "itemId">,
  sent: SentAnswers
): boolean {
  const own = tableKey === "concepts" ? rowId : itemId
  const concepts = conceptsIn(sent)
  const ownName = concepts.find(({ key }) => key === own)?.cells.name

  const others = concepts
    .filter(({ key }) => key !== own)
    .flatMap(({ key, cells: { name = "" } }) =>
      name === "" || name === ownName ? [key] : [key, name]
    )

  return hasWholeWord(why.replace(/RSK-C\d+/gi, " "), others)
}

const rowIn = (
  { screen }: SentAnswers,
  { tableKey, rowId }: Pick<CandidateSuggestion, "tableKey" | "rowId">
) => screen.grids?.[tableKey]?.rows.find(({ key }) => key === rowId)

const isAt = (
  { tableKey, cellKey, itemId }: CandidateSuggestion,
  grid: string,
  cell: string,
  of: "item" | "row"
) => tableKey === grid && cellKey === cell && (of === "row") === (itemId === "")

// ---- Concept Synthesis ----

// The Fixed specifications a Why names. Only those were sent.
const fixedNamedIn = (why: string, { otherScreens }: SentAnswers) =>
  (otherScreens[MASTER_SPEC]?.tables.specifications ?? []).flatMap(({ key }) =>
    hasWholeWord(why, [key]) ? [key] : []
  )

function checkSynthesis(
  suggestion: CandidateSuggestion,
  { sent, isWhyRefused }: { sent: SentAnswers; isWhyRefused: boolean }
): FurtherCheckResult {
  const { kind, tableKey, itemId = "", held, secondRowId } = suggestion

  if (kind === NOT_WHAT_WAS_CHOSEN) {
    const [cell = "", ...others] = Object.keys(held)

    return tableKey === "concepts" &&
      secondRowId === null &&
      others.length === 0 &&
      TEXTS.includes(cell) &&
      held[cell] !== ""
      ? "keep"
      : "drop"
  }

  if (!isAt(suggestion, "path", "option", "item") || held.option === "") {
    return "drop"
  }

  if (kind === DO_NOT_WORK_TOGETHER) {
    return secondRowId !== null &&
      suggestion.secondTableKey === undefined &&
      held[secondRowKey("option")] !== ""
      ? "keep"
      : "drop"
  }

  const [spec, ...more] = fixedNamedIn(suggestion.reason, sent)
  const concept = conceptsIn(sent).find(({ key }) => key === itemId)

  return !isWhyRefused &&
    secondRowId === null &&
    spec !== undefined &&
    more.length === 0 &&
    !picksOf(concept?.cells.notMet).includes(spec)
    ? "keep"
    : "drop"
}

const noteAt = (
  at: Pick<AnsweredSuggestion, "kind" | "table" | "row" | "quote">,
  cell: string
): AnsweredSuggestion => ({
  ...at,
  mode: "note",
  item: null,
  secondRow: null,
  secondTable: null,
  cells: [{ cell, value: null }],
  why: "",
})

const practiceOnSynthesis = (sent: SentAnswers): AnsweredSuggestion[] =>
  conceptsIn(sent).flatMap(({ key, cells: { strength = "" } }) =>
    hasWholeWord(strength, ["electricity"])
      ? [
          noteAt(
            {
              kind: NOT_WHAT_WAS_CHOSEN,
              table: "concepts",
              row: key,
              quote: strength,
            },
            "strength"
          ),
        ]
      : []
  )

export const synthesisCheck: ScreenAiCheck = {
  toolId: CONCEPT_SYNTHESIS,
  sentText:
    "The concepts with their options, strengths and risks, and the Fixed specifications, are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: MASTER_SPEC,
      tables: {
        specifications: [
          "id",
          "parameter",
          "comparison",
          "target",
          "upTo",
          "targetText",
          "unit",
        ],
      },
      onlyWhere: { specifications: { column: "priority", is: "F" } },
    },
  ],
  tables: {
    // Never the cost.
    concepts: {
      sent: ["id", "name", "meetsFixed", "notMet", "strength", "risk"],
      editable: [],
    },
  },
  grids: { path: { shows: ["name"], cells: ["option"] } },
  restsOn: { [MAY_BREAK_FIXED]: { item: ["notMet"] } },
  kinds: [DO_NOT_WORK_TOGETHER, MAY_BREAK_FIXED, NOT_WHAT_WAS_CHOSEN],
  refusedWords,
  refusesWhy: namesOtherConcept,
  instructions: `Question the team's concepts (table concepts) and the option each takes in every row of the grid path. You only leave notes, for the team to think about:
- ${DO_NOT_WORK_TOGETHER} (on path.option of one concept): two options of the same concept can not work in one machine, such as a brake that cuts electric power on a petrol engine. Set row to one option's row, secondRow to the other's, item to the concept and secondTable to null.
- ${MAY_BREAK_FIXED} (on path.option of one concept): an option goes against one specification of <context>. Name exactly that one ID in why, such as "DS-016 allows at most 1.5 kW." Never name one that the concept lists under Fixed Specs Not Met.
- ${NOT_WHAT_WAS_CHOSEN} (on concepts.name, concepts.strength or concepts.risk): the text claims something that the chosen options do not give, or rule out.
- Quote the words of the option or the text you question.
- In why, name no concept other than the one the note is about. Never compare concepts, never say which is better, and never suggest another option.`,
  checkSuggestion: checkSynthesis,
  noteIdentity: ({ kind, reason }, sent) =>
    kind === MAY_BREAK_FIXED ? fixedNamedIn(reason, sent)[0] : undefined,
  practice: practiceOnSynthesis,
}

// ---- Believe & Pugh ----

const isSure = (row: SentGridRow | undefined, concept: string) => {
  const confidence = row?.cells[concept]?.confidence ?? ""

  return confidence !== "" && Number(confidence) >= NEEDS_EVIDENCE
}

// Whether every concept has a score in the row, and the highest and the lowest are far
// enough apart to need a reason.
function isFarApart(
  row: SentGridRow | undefined,
  concepts: readonly string[]
): boolean {
  const scores = concepts.map((concept) => row?.cells[concept]?.score ?? "")

  if (scores.length === 0 || scores.includes("")) {
    return false
  }

  const numbers = scores.map(Number)

  return (
    rounded(Math.max(...numbers) - Math.min(...numbers)) >= LEAST_DIFFERENCE
  )
}

function checkChoice(
  suggestion: CandidateSuggestion,
  { sent }: { sent: SentAnswers }
): FurtherCheckResult {
  const { kind, tableKey, itemId = "", secondRowId } = suggestion
  const row = rowIn(sent, suggestion)
  const concepts = sent.screen.grids?.[tableKey]?.items ?? []

  const keepIf = (isKept: boolean): FurtherCheckResult =>
    isKept ? "keep" : "drop"

  switch (kind) {
    case NOTHING_TO_CHECK:
      return keepIf(
        isAt(suggestion, "believe", "evidence", "row") &&
          secondRowId === null &&
          row?.own.evidence !== "" &&
          concepts.some((concept) => isSure(row, concept))
      )
    case EVIDENCE_ELSEWHERE:
      return keepIf(
        isAt(suggestion, "believe", "confidence", "item") &&
          secondRowId === null &&
          row?.own.evidence !== "" &&
          isSure(row, itemId)
      )
    case RISK_STILL_OPEN:
      return keepIf(
        isAt(suggestion, "believe", "confidence", "item") &&
          suggestion.secondTableKey === "risks" &&
          isSure(row, itemId) &&
          (sent.screen.tables.risks ?? []).some(
            ({ key, cells }) => key === secondRowId && cells.status === OPEN
          )
      )
    case SCORE_NOT_EXPLAINED:
      return keepIf(
        isAt(suggestion, "pugh", "rationale", "row") &&
          secondRowId === null &&
          isFarApart(row, concepts)
      )
    default:
      return "drop"
  }
}

// The scores as they were sent, as the screen itself works with them.
const scoresIn = (rows: readonly SentGridRow[], concept: string) => ({
  own: {},
  cells: {
    [concept]: Object.fromEntries(
      rows.map(({ key, cells }) => [
        key,
        Object.fromEntries(
          Object.entries(cells[concept] ?? {}).flatMap(([cell, score]) =>
            score === "" ? [] : [[cell, Number(score)]]
          )
        ),
      ])
    ),
  },
})

// The concepts whose average Believe is under 0.60, as the screen works it out.
export function uncertainConcepts({ screen }: SentAnswers): AppFinding[] {
  const { items = [], rows = [] } = screen.grids?.believe ?? {}

  return items.flatMap((id) => {
    const scores = believeRowsOf(id, scoresIn(rows, id))
    const believe = averageOf(scores.map((row) => row.believe))

    if (believe === undefined || believe >= PROMISING) {
      return []
    }

    const named = scores.flatMap((row, index) =>
      row.believe !== undefined && rounded(row.believe) < PROMISING
        ? [String(index + 1)]
        : []
    )

    // Not viable must not read as 0.400.
    const average = scoreBelow(believe, believe < VIABLE ? VIABLE : PROMISING)

    return [
      {
        kind: UNCERTAIN_CONCEPT,
        tableKey: "believe",
        findingKey: id,
        named,
        reason: `${id} averages ${average}: ${meaningOf(believe)}. Under 0.60: ${named.length === 1 ? "criterion" : "criteria"} ${inWords(named)}.`,
      },
    ]
  })
}

const SURE = "We are sure"

const practiceOnChoice = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.grids?.believe?.rows ?? []).flatMap(({ name, own }) =>
    own.evidence?.startsWith(SURE)
      ? [
          noteAt(
            {
              kind: NOTHING_TO_CHECK,
              table: "believe",
              row: name,
              quote: SURE,
            },
            "evidence"
          ),
        ]
      : []
  )

export const choiceCheck: ScreenAiCheck = {
  toolId: BELIEVE_AND_PUGH,
  sentText:
    "The scores, evidence, reasons and risks of this screen, and the concepts with their options, are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: CONCEPT_SYNTHESIS,
      tables: { concepts: ["id", "name", "strength", "risk"] },
      grids: { path: { shows: ["name"], cells: ["option"] } },
    },
  ],
  tables: {
    // Never the owner.
    risks: {
      sent: ["id", "risk", "severity", "plan", "status"],
      editable: [],
    },
  },
  // Never a weight, an average, a total or the result.
  grids: {
    believe: { own: ["evidence"], cells: ["knowledge", "confidence"] },
    pugh: { own: ["criterion", "rationale"], cells: ["score"] },
  },
  restsOn: {
    [EVIDENCE_ELSEWHERE]: { row: ["evidence"] },
    [RISK_STILL_OPEN]: { second: ["risk", "status"] },
  },
  kinds: [
    NOTHING_TO_CHECK,
    EVIDENCE_ELSEWHERE,
    RISK_STILL_OPEN,
    SCORE_NOT_EXPLAINED,
  ],
  refusedWords,
  refusesWhy: namesOtherConcept,
  instructions: `Question what the team bases its scores on. In the grid believe each concept has Knowledge and Confidence from 0 to 1 for each criterion, and one Evidence for the row. In the grid pugh each concept has a score from 1 to 5, and one Trade-Off Rationale for the row. The options of each concept are in <context>. You only leave notes, for the team to think about:
- ${NOTHING_TO_CHECK} (on believe.evidence, item null): the evidence is only an opinion, such as "We are sure", and names no test, count, source, price, drawing or person asked. Only where a concept has a confidence of ${NEEDS_EVIDENCE} or more in that row.
- ${EVIDENCE_ELSEWHERE} (on believe.confidence of one concept): the evidence of the row is about a part that this concept does not use. Only where that confidence is ${NEEDS_EVIDENCE} or more. Quote the evidence.
- ${RISK_STILL_OPEN} (on believe.confidence of one concept): a risk whose status is ${OPEN} speaks against this confidence. Only where it is ${NEEDS_EVIDENCE} or more. Set secondRow to the risk's ID and secondTable to risks. Quote the risk.
- ${SCORE_NOT_EXPLAINED} (on pugh.rationale, item null): the highest and the lowest score of the row are ${LEAST_DIFFERENCE} or more apart, and the reason does not say why.
- In why, name no concept other than the one the note is about, and none in a note about a whole row. Never give a score, never say which concept is better and never name one that should be taken.`,
  appFindings: uncertainConcepts,
  checkSuggestion: checkChoice,
  practice: practiceOnChoice,
}
