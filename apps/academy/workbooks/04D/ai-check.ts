import type {
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { isNoteOn } from "@/lib/ai-note-place"
import { tableOf } from "@/lib/gate"
import { textIn } from "@/lib/proto-kit"
import {
  CRITERIA_AND_WEIGHTS,
  SENSITIVITY_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"

import { YES } from "../settled-tables"
import { sensitivityIn, shiftOf, shiftText } from "./sensitivity"
import { gaps, scenarios } from "./sensitivity-tables"
import {
  alternatives,
  boundaries,
  criteria,
  FROM_LITERATURE,
  MEASURED,
} from "./tables"
import { clearestOf, untestedOtherWinners } from "./untested-shifts"

// AI-04 on P4.1, P4.2 and P4.4: what makes a comparison of technologies unfair. The AI is
// never told which option wins, and never says it. P4.3 has no helper for that reason.

export const NOT_MEASURED_ALIKE = "not_measured_alike"

export const WINNER_HANGS_ON_WEIGHTS = "winner_hangs_on_weights"

export const COUNTED_TWICE = "counted_twice"

export const WRITTEN_FOR_ONE_OPTION = "written_for_one_option"

export const NOT_COMPARABLE = "not_comparable"

export const ACTION_DOES_NOT_FIND_IT = "action_does_not_find_it"

const BOUNDARIES = boundaries.field.key

const CRITERIA = criteria.field.key

const ALTERNATIVES = alternatives.field.key

const SCENARIOS = scenarios.field.key

const GAPS = gaps.field.key

const REFUSED_WORDS = ["winner", "wins", "best", "better", "recommend"] as const

const NEVER_SAY = `Write notes only; never propose cell changes. Never say or hint which option comes out ahead, and never compare the options' results.`

// Without Owner, which holds roles, and without what the app fills in or counts.
const boundaryColumns = ["id", "dimension", "basis", "source", "guardrail"]

const criteriaAiCheck: ScreenAiCheck = {
  toolId: CRITERIA_AND_WEIGHTS,
  tables: {
    [BOUNDARIES]: { sent: boundaryColumns, editable: [] },
    [CRITERIA]: {
      sent: [
        "id",
        "dimension",
        "name",
        "unit",
        "direction",
        "weight",
        "scoringRule",
      ],
      editable: [],
    },
  },
  kinds: [COUNTED_TWICE, WRITTEN_FOR_ONE_OPTION],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the criteria by which technologies are compared. ${NEVER_SAY}
- ${COUNTED_TWICE} (on ${CRITERIA}, cell name only): two criteria measure the same thing under two names, so it weighs double. Set row to one of them and secondRow to the other.
- ${WRITTEN_FOR_ONE_OPTION} (on ${CRITERIA}, cell name or scoringRule): the criterion describes one technology, so only that one can score well. Leave secondRow null.`,
  sentText:
    "The boundaries and the criteria with their weights (without owners) are sent to Anthropic, an AI service.",
  checkSuggestion(suggestion) {
    const isInPlace =
      suggestion.kind === COUNTED_TWICE
        ? isNoteOn(suggestion, {
            table: CRITERIA,
            on: ["name"],
            isAboutTwo: true,
          })
        : isNoteOn(suggestion, {
            table: CRITERIA,
            on: ["name", "scoringRule"],
          })

    return isInPlace ? "keep" : "drop"
  },
}

const isMeasured = (evidence: string) =>
  evidence === MEASURED || evidence === FROM_LITERATURE

function registryWarnings({ values }: ScreenAnswers): ScreenWarning[] {
  const included = tableOf(values, ALTERNATIVES).flatMap((row) => {
    const id = textIn(row, "id")
    const evidence = textIn(row, "evidence")

    return id !== "" && evidence !== "" && row.included === YES
      ? [{ id, evidence }]
      : []
  })

  if (!included.some(({ evidence }) => isMeasured(evidence))) {
    return []
  }

  return included.flatMap(({ id, evidence }) =>
    isMeasured(evidence)
      ? []
      : [
          {
            kind: NOT_MEASURED_ALIKE,
            place: {
              type: "rowCell",
              field: ALTERNATIVES,
              rowId: id,
              column: "evidence",
            },
            key: id,
            sentence: `${id} rests on ${evidence}, and is scored beside measured data.`,
          },
        ]
  )
}

// Whether the text names a boundary that was sent, such as BND-01.
function namesBoundary(text: string, { otherScreens }: SentAnswers): boolean {
  const named = new Set(text.toUpperCase().match(/\bBND-\d+\b/g))

  return (otherScreens[CRITERIA_AND_WEIGHTS]?.tables[BOUNDARIES] ?? []).some(
    ({ key }) => named.has(key)
  )
}

const registryAiCheck: ScreenAiCheck = {
  toolId: TECH_REGISTRY,
  tables: {
    [ALTERNATIVES]: {
      sent: [
        "id",
        "technology",
        "shortName",
        "origin",
        "trl",
        "evidence",
        "credibility",
        "dataYear",
        "included",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: CRITERIA_AND_WEIGHTS,
      tables: { [BOUNDARIES]: boundaryColumns },
    },
  ],
  kinds: [NOT_COMPARABLE],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the options against the boundaries of the comparison in context. ${NEVER_SAY}
- ${NOT_COMPARABLE} (on ${ALTERNATIVES}, cell technology only): an option with Included? on Yes works on another scale or in another way than a boundary allows. Name the ID of that boundary, such as BND-01, in why. Leave secondRow null.
- For ${NOT_MEASURED_ALIKE} warnings in <warnings>, advise which independent test or published measurement to look for.`,
  sentText:
    "The options and the boundaries of the comparison (without owners or the raw values) are sent to Anthropic, an AI service.",
  warnings: { find: registryWarnings },
  checkSuggestion(suggestion, { sent, isWhyRefused }) {
    const option = sent.screen.tables[ALTERNATIVES]?.find(
      ({ key }) => key === suggestion.rowId
    )

    return isNoteOn(suggestion, { table: ALTERNATIVES, on: ["technology"] }) &&
      option?.cells.included === YES &&
      !isWhyRefused &&
      namesBoundary(suggestion.reason, sent)
      ? "keep"
      : "drop"
  },
}

function sensitivityWarnings({
  values,
  around,
}: ScreenAnswers): ScreenWarning[] {
  const { comparison, isJudged, each } = sensitivityIn(values, around)

  if (!isJudged) {
    return []
  }

  const by = shiftOf(around.limits)

  const changes = untestedOtherWinners(comparison, {
    by,
    tested: tableOf(values, SCENARIOS).flatMap((row, index) =>
      each[index]!.isFinished
        ? [{ more: textIn(row, "more"), less: textIn(row, "less") }]
        : []
    ),
  })

  const clearest = clearestOf(changes)

  if (!clearest) {
    return []
  }

  const { more, less, winner } = clearest
  const size = shiftText(by)
  const ending = winner ? `${winner} wins` : "nobody wins alone"
  const change = `${size} from ${less} to ${more}, and ${ending}.`

  return [
    {
      kind: WINNER_HANGS_ON_WEIGHTS,
      place: { type: "table", field: SCENARIOS },
      key: "weights",
      sentence:
        changes.length === 1
          ? `1 change of ${size} that you did not test gives another winner: ${change}`
          : `${changes.length} changes of ${size} that you did not test give another winner. The clearest: ${change}`,
      // It names a winner, which the AI is never told.
      noAiAdvice: true,
    },
  ]
}

const sensitivityAiCheck: ScreenAiCheck = {
  toolId: SENSITIVITY_AND_GAPS,
  tables: {
    [GAPS]: {
      sent: ["id", "missing", "targets", "impact", "action"],
      editable: [],
    },
  },
  kinds: [ACTION_DOES_NOT_FIND_IT],
  refusedWords: REFUSED_WORDS,
  instructions: `Review how the team will find the data its comparison still lacks. ${NEVER_SAY}
- ${ACTION_DOES_NOT_FIND_IT} (on ${GAPS}, cells action and missing): the Action / Test Needed cannot give the missing data of its row. Leave secondRow null.`,
  sentText:
    "The missing data with its options, impact and action (without owners, the scenarios or their results) is sent to Anthropic, an AI service.",
  warnings: { find: sensitivityWarnings },
  checkSuggestion: (suggestion) =>
    isNoteOn(suggestion, { table: GAPS, on: ["action"], with: ["missing"] })
      ? "keep"
      : "drop",
}

export const kinds04D = {
  [NOT_MEASURED_ALIKE]: {
    name: "Not measured like the others",
    fallback: "Look for a test by somebody else, or say it in the trade-offs.",
    noteOnly: true,
  },
  [WINNER_HANGS_ON_WEIGHTS]: {
    name: "The winner hangs on the weights",
    fallback: "Test the clearest one, and say why your weights are right.",
    noteOnly: true,
  },
  [COUNTED_TWICE]: {
    name: "Counted twice",
    fallback:
      "These two measure the same thing. Join them, or say how they differ.",
    noteOnly: true,
  },
  [WRITTEN_FOR_ONE_OPTION]: {
    name: "Written for one option",
    fallback:
      "Only one kind of option can do well here. Say what is needed instead.",
    noteOnly: true,
  },
  [NOT_COMPARABLE]: {
    name: "Not comparable",
    fallback: "This option does not meet a boundary of the comparison.",
    noteOnly: true,
  },
  [ACTION_DOES_NOT_FIND_IT]: {
    name: "Action does not find it",
    fallback: "This action does not give the missing data.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds04D,
  screens: {
    [CRITERIA_AND_WEIGHTS]: criteriaAiCheck,
    [TECH_REGISTRY]: registryAiCheck,
    [SENSITIVITY_AND_GAPS]: sensitivityAiCheck,
  },
}
