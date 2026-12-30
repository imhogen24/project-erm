import type {
  AppFinding,
  CheckKind,
  ScreenAiCheck,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { sentRowOf } from "@/lib/ai-rule-parts"
import {
  addsSearchWords,
  excludesMore,
  isClosedSearch,
  keepsSearchWords,
} from "@/lib/search-strings"
import { sharedIdentifiers } from "@/lib/source-identifiers"
import {
  EVIDENCE_AND_PRIOR_ART,
  RESEARCH_AIMS,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
} from "@/lib/tool-id"

import { isInPlace, type PlacesByKind } from "../scope-ai"
import { evidence, NO_LEGAL_CLAIM, priorArt } from "./evidence-tables"
import { reviews, searches } from "./search-tables"
import { INCLUDED, sources } from "./source-table"

// The AI helper's rules for P3.1 Search & Keywords, P3.2 Source Screening Log and P3.3
// Evidence & Prior Art. Pure functions: never imports server/.

export const MORE_SEARCH_WORDS = "more_search_words"

export const SAME_SOURCE_TWICE = "same_source_twice"

export const NO_NUMBER_IN_FINDING = "no_number_in_finding"

export const LEGAL_OPINION = "legal_opinion"

// Tables of 04A.
const QUESTIONS = "questions"

const OBJECTIVES = "objectives"

const EXECUTED = "Executed"

const kinds = {
  [MORE_SEARCH_WORDS]: {
    name: "More search words",
    fallback: "Another word for the same thing finds more records.",
  },
  [SAME_SOURCE_TWICE]: {
    name: "The same source twice",
    fallback: "These look like the same source. Keep one.",
    noteOnly: true,
  },
  [NO_NUMBER_IN_FINDING]: {
    name: "No number in the finding",
    fallback:
      "Give the value the source reports, with its unit and conditions.",
    noteOnly: true,
  },
  [LEGAL_OPINION]: {
    name: "Legal opinion",
    fallback: "This is a legal opinion. Write only how it works.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

const searchPlaces: PlacesByKind = {
  vague_word: { [reviews.field.key]: ["scope"] },
  [MORE_SEARCH_WORDS]: { [searches.field.key]: ["query"] },
}

// Once a search was run, its record counts belong to the words that were searched.
const searchRestsOn = { [MORE_SEARCH_WORDS]: { row: ["status"] } }

export const searchAiCheck: ScreenAiCheck = {
  toolId: SEARCH_STRATEGY,
  sentText:
    "The review limits and the searches, without dates and record counts, and the research questions and objectives of P1 are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: RESEARCH_AIMS,
      tables: {
        [QUESTIONS]: ["id", "question"],
        [OBJECTIVES]: ["id", "statement"],
      },
    },
  ],
  tables: {
    [reviews.field.key]: {
      sent: ["id", "dimension", "scope", "answers"],
      editable: ["scope"],
      rowLinks: {
        answers: [
          {
            toolId: RESEARCH_AIMS,
            table: QUESTIONS,
            multiple: true,
          },
          {
            toolId: RESEARCH_AIMS,
            table: OBJECTIVES,
            multiple: true,
          },
        ],
      },
    },
    [searches.field.key]: {
      sent: ["id", "database", "query", "filters", "status"],
      editable: ["query"],
    },
  },
  restsOn: searchRestsOn,
  kinds: ["vague_word", MORE_SEARCH_WORDS],
  instructions: `Check the review limits and the searches:
- vague_word (on reviews, cell scope): a word nobody can measure, such as recent, small or good.
- more_search_words (on searches, cell query): only for a search whose status is not Executed. A word in it has a common other name that is missing, such as "manioc" for "cassava". Propose the whole search string with the other names added with OR. Keep every word that is there, in the same quotation marks, and close every bracket and quotation mark.

You may propose a change only for scope of reviews, and for query of a search that was not run yet.`,
  checkSuggestion(suggestion, { sent }) {
    // A change also holds the status it rests on, which is not a cell it names.
    const named =
      suggestion.mode === "change"
        ? { ...suggestion, held: suggestion.cells }
        : suggestion

    if (!isInPlace(searchPlaces, named)) {
      return "drop"
    }

    if (suggestion.kind !== MORE_SEARCH_WORDS) {
      return "keep"
    }

    const { query = "", status } = sentRowOf(suggestion, sent)?.cells ?? {}

    if (status === EXECUTED) {
      return "drop"
    }

    const given = suggestion.cells.query

    return given === undefined ||
      (isClosedSearch(given) &&
        keepsSearchWords(query, given) &&
        addsSearchWords(query, given) &&
        !excludesMore(query, given))
      ? "keep"
      : "drop"
  },
}

const screeningPlaces: PlacesByKind = {
  [SAME_SOURCE_TWICE]: { [sources.field.key]: ["author", "title"] },
}

function identifierFindings({ screen }: SentAnswers): AppFinding[] {
  const shared = sharedIdentifiers(
    (screen.tables[sources.field.key] ?? []).map(({ key, cells }) => ({
      id: key,
      texts: [cells.author ?? "", cells.title ?? ""],
    }))
  )

  return shared.map(({ identifier, ids }) => ({
    kind: SAME_SOURCE_TWICE,
    tableKey: sources.field.key,
    findingKey: `identifier ${identifier}`,
    named: ids,
    reason: `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)} have the same identifier: ${identifier}.`,
  }))
}

export const screeningAiCheck: ScreenAiCheck = {
  toolId: SOURCE_SCREENING,
  sentText:
    "The authors, titles, types and stages of the sources are sent to Anthropic, an AI service.",
  tables: {
    [sources.field.key]: {
      sent: ["id", "author", "title", "type", "stage"],
      editable: [],
    },
  },
  kinds: [SAME_SOURCE_TWICE],
  instructions: `Look for sources that are listed twice. Write notes only.
- same_source_twice (cell title): two rows are the same work under another title, such as a preprint and the paper it became. Name the other row in secondRow. Two works of the same authors, or on the same subject, are not the same work.`,
  appFindings: identifierFindings,
  checkSuggestion(suggestion, { findings }) {
    const { rowId, secondRowId } = suggestion

    if (
      !isInPlace(screeningPlaces, suggestion) ||
      rowId === null ||
      secondRowId === null
    ) {
      return "drop"
    }

    return findings.some(
      ({ named }) => named.includes(rowId) && named.includes(secondRowId)
    )
      ? "drop"
      : "keep"
  },
}

const evidencePlaces: PlacesByKind = {
  does_not_fit_source: {
    [evidence.field.key]: ["source", "methodology", "findings"],
  },
  [NO_NUMBER_IN_FINDING]: { [evidence.field.key]: ["findings"] },
  [LEGAL_OPINION]: {
    [priorArt.field.key]: [
      "reference",
      "mechanism",
      "window",
      "strength",
      "gap",
    ],
  },
}

const evidenceRestsOn = {
  does_not_fit_source: { row: ["source"] },
  [LEGAL_OPINION]: { row: ["legalClaim"] },
}

export const evidenceAiCheck: ScreenAiCheck = {
  toolId: EVIDENCE_AND_PRIOR_ART,
  sentText:
    "The evidence, the prior art, and the authors and titles of the included sources of P3.2 are sent to Anthropic, an AI service.",
  otherScreens: [
    {
      toolId: SOURCE_SCREENING,
      tables: { [sources.field.key]: ["id", "author", "title"] },
      onlyWhere: { [sources.field.key]: { column: "stage", is: INCLUDED } },
    },
  ],
  tables: {
    [evidence.field.key]: {
      sent: ["id", "source", "methodology", "findings", "assumptions", "theme"],
      editable: [],
      rowLinks: {
        source: [{ toolId: SOURCE_SCREENING, table: sources.field.key }],
      },
    },
    [priorArt.field.key]: {
      sent: [
        "id",
        "reference",
        "mechanism",
        "window",
        "strength",
        "gap",
        "legalClaim",
      ],
      editable: [],
    },
  },
  restsOn: evidenceRestsOn,
  kinds: ["does_not_fit_source", NO_NUMBER_IN_FINDING, LEGAL_OPINION],
  instructions: `Check the evidence against the included sources in context, and the prior art. Write notes only: what a source says comes from the source. Never state whether a patent holds or may be used.
- does_not_fit_source (on evidence, cell findings): the findings are about something else than the title of the linked source.
- no_number_in_finding (on evidence, cell findings): the finding has no value, or a value without a unit or its conditions.
- legal_opinion (on priorArt, the cell with the text): only while Legal FTO Claim? is No (Tech Only). The text says whether a patent holds, was infringed, has run out or may be used.`,
  checkSuggestion(suggestion, { sent }) {
    if (!isInPlace(evidencePlaces, suggestion)) {
      return "drop"
    }

    // One that is marked as a legal claim already stops the phase.
    return suggestion.kind === LEGAL_OPINION &&
      sentRowOf(suggestion, sent)?.cells.legalClaim !== NO_LEGAL_CLAIM
      ? "drop"
      : "keep"
  },
}

export const aiCheck: WorkbookAiCheck = {
  kinds,
  screens: {
    [SEARCH_STRATEGY]: searchAiCheck,
    [SOURCE_SCREENING]: screeningAiCheck,
    [EVIDENCE_AND_PRIOR_ART]: evidenceAiCheck,
  },
}
