import type { JsonObject } from "@/db/schema"
import type { AnsweredSuggestion } from "@/lib/ai-check"
import { tableOf } from "@/lib/gate"
import {
  EVIDENCE_AND_PRIOR_ART,
  INVESTIGATION_PLAN,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"

import { sampleEvidence } from "./seed-evidence"
import { sampleSources } from "./seed-investigation"
import { sampleScreening, sampleSearch } from "./seed-literature"

// What the teams of RDP-483 filled in otherwise than the sheets of 04B and 04C, and what
// an AI would answer about it. In a file with no seed in it, so tests can read it.

const withCells =
  (place: number, cells: JsonObject) => (row: JsonObject, index: number) =>
    index === place - 1 ? { ...row, ...cells } : row

// SRC-04, INV-01 and INV-05 are as in the sheet.
export const checkedSources: JsonObject = {
  ...sampleSources,
  limitations: tableOf(sampleSources, "limitations").map(
    withCells(1, {
      description: "Operators say that cloud cuts the solar gain by a third",
    })
  ),
}

export const checkedSearch: JsonObject = {
  ...sampleSearch,
  searches: [
    ...tableOf(sampleSearch, "searches"),
    {
      database: "Scopus",
      query: '("solar thermal" AND "biomass")',
      filters: "2016–2026",
      status: "Planned",
    },
  ],
}

export const checkedScreening: JsonObject = {
  ...sampleScreening,
  sources: [
    ...tableOf(sampleScreening, "sources"),
    {
      author: "Aregbesola (2021)",
      title: "Flash drying of cassava mash, https://doi.org/10.1016/J.JFE.2021",
      type: "Journal Paper",
      questions: "RQ-01",
      stage: "Pending",
    },
  ],
}

export const checkedEvidence: JsonObject = {
  ...sampleEvidence,
  evidence: tableOf(sampleEvidence, "evidence").map(
    withCells(5, { findings: "Fuel use is low and the dryers work well." })
  ),
  priorArt: tableOf(sampleEvidence, "priorArt").map(
    withCells(2, {
      gap: "Free to use, because the patent has run out in Ghana",
    })
  ),
}

type Written = Pick<
  AnsweredSuggestion,
  "kind" | "table" | "row" | "why" | "quote"
>

const change = (
  at: Written,
  cell: string,
  value: string
): AnsweredSuggestion => ({
  ...at,
  mode: "change",
  secondRow: null,
  cells: [{ cell, value }],
})

const note = (at: Written, cell: string): AnsweredSuggestion => ({
  ...at,
  mode: "note",
  secondRow: null,
  cells: [{ cell, value: null }],
})

export type Answers = readonly [
  toolId: string,
  suggestions: AnsweredSuggestion[],
][]

// Gives these answers in place of an AI.
export const saying = (suggestions: AnsweredSuggestion[]): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify({ suggestions })),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

export const fieldAnswers: Answers = [
  [
    INVESTIGATION_PLAN,
    [
      change(
        {
          kind: "does_not_fit_source",
          table: "objectives",
          row: "INV-01",
          why: "RQ-01 is about air velocity. RQ-02 and GAP-02 are about the sun.",
          quote: "12 m² solar collector",
        },
        "answers",
        "RQ-02, GAP-02"
      ),
      note(
        {
          kind: "missing_unit",
          table: "objectives",
          row: "INV-05",
          why: "The pressure drop has no unit.",
          quote: "Delta-P",
        },
        "parameter"
      ),
    ],
  ],
  [
    SOURCE_LOG,
    [
      change(
        {
          kind: "estimate_as_fact",
          table: "limitations",
          row: "LIM-01",
          why: "Operators said this. Nobody measured it.",
          quote: "Operators say",
        },
        "evidence",
        "Stakeholder Est."
      ),
      note(
        {
          kind: "not_proven",
          table: "sources",
          row: "SRC-04",
          why: "",
          quote: "(Unverified)",
        },
        "title"
      ),
    ],
  ],
]

// Source Screening Log has only what the app finds itself.
export const literatureAnswers: Answers = [
  [
    SEARCH_STRATEGY,
    [
      change(
        {
          kind: "more_search_words",
          table: "searches",
          row: "QRY-06",
          why: "Papers also write solar collector, and name the fuel.",
          quote: "solar thermal",
        },
        "query",
        '("solar thermal" OR "solar collector") AND ("biomass" OR "palm kernel shell")'
      ),
    ],
  ],
  [SOURCE_SCREENING, []],
  [
    EVIDENCE_AND_PRIOR_ART,
    [
      note(
        {
          kind: "no_number_in_finding",
          table: "evidence",
          row: "EVD-05",
          why: "",
          quote: "Fuel use is low",
        },
        "findings"
      ),
      note(
        {
          kind: "legal_opinion",
          table: "priorArt",
          row: "PAT-02",
          why: "",
          quote: "Free to use",
        },
        "gap"
      ),
    ],
  ],
]
