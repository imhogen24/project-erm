import {
  sharedKinds,
  type AnsweredSuggestion,
  type CandidateSuggestion,
  type CheckKind,
  type ScreenAiCheck,
  type ScreenAnswers,
  type ScreenWarning,
  type SentAnswers,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import {
  isOnCell,
  namesWhole,
  NEVER_SAFE,
  otherRowsOf,
  sentRowOf,
  workedColumns,
} from "@/lib/ai-rule-parts"
import { controlVariablesOf, VARIABLES } from "@/lib/control-limits"
import { HAZARDS, hazardsOf, unguardedHazardsOf } from "@/lib/hazop"
import { namedList } from "@/lib/named-problem"
import {
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  PARAMS_AND_SAFETY,
  SCOPE_AND_TWI,
} from "@/lib/tool-id"
import { scopeValues } from "@/lib/work-instructions"
import { rangeText, safetyChecksOf, settingsValues } from "@/lib/work-settings"

import { sops, steps } from "./scope-tables"
import { OWN_LIMITS, parameters, safety } from "./settings-tables"

// The AI helper of 03G: Scope & TWI Breakdown (03G-P7.1) and Params PPE & LOTO (03G-P7.2),
// for a new line and for one that is improved, which has no P5.
// Pure functions: runs in the browser and on the server, never imports server/.

export const HAZARD_WITHOUT_CHECK = "hazard_without_safety_check"

export const PROTECTION_DOES_NOT_FIT = "protection_does_not_fit"

export const NOT_LIMIT_OF_P5 = "not_limit_of_p5"

const VAGUE_WORD = "vague_word"

const MISSING_NUMBER = "missing_number"

const SOPS = sops.field.key

const STEPS = steps.field.key

const PARAMETERS = parameters.field.key

const SAFETY = safety.field.key

// One note for each key point with the word "well".
const practiceOnScope = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables[STEPS] ?? []).flatMap(({ key, cells }) => {
    const { keyPoint = "" } = cells

    return /\bwell\b/i.test(keyPoint)
      ? [
          {
            kind: VAGUE_WORD,
            mode: "note" as const,
            table: STEPS,
            row: key,
            secondRow: null,
            cells: [{ cell: "keyPoint", value: null }],
            why: sharedKinds.vague_word.fallback,
            quote: keyPoint,
          },
        ]
      : []
  })

const scopeAiCheck: ScreenAiCheck = {
  toolId: SCOPE_AND_TWI,
  tables: {
    [SOPS]: {
      sent: ["id", "name", "machines", "role", "boundary", "skill", "rev"],
      editable: [],
    },
    [STEPS]: {
      sent: [
        "id",
        "sop",
        "step",
        "equipment",
        "keyPoint",
        "reason",
        "prevented",
        "minutes",
        "visual",
      ],
      editable: [],
    },
  },
  alsoSent: ({ values }) => ({
    results: [
      workedColumns(sops.field, { values, worked: scopeValues(values) }),
    ],
  }),
  kinds: [VAGUE_WORD, MISSING_NUMBER],
  refusedWords: NEVER_SAFE,
  instructions: `Review the step-by-step work instructions (TWI) of a process line. Write notes only; never propose cell changes. Never state that anything is safe.
- ${VAGUE_WORD} (on ${STEPS}, cell step or keyPoint): flag a word nobody can check, such as well, carefully or enough.
- ${MISSING_NUMBER} (on ${STEPS}, cell keyPoint): flag something to set or to watch that has no value.`,
  sentText:
    "The work instructions and their steps are sent to Anthropic, an AI service.",
  practice: practiceOnScope,
  checkSuggestion: (suggestion) =>
    isOnCell(suggestion, STEPS, "keyPoint") ||
    (suggestion.kind === VAGUE_WORD && isOnCell(suggestion, STEPS, "step"))
      ? "keep"
      : "drop",
}

function settingsWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  // A project that improves a process has no P5, and so no hazards.
  const hazards = unguardedHazardsOf(
    hazardsOf(around.records[HAZOP_MATRIX]),
    safetyChecksOf(around.records, values)
  )

  return hazards.length === 0
    ? []
    : [
        {
          kind: HAZARD_WITHOUT_CHECK,
          place: { type: "table", field: SAFETY },
          key: "hazards",
          sentence: `No safety check names ${namedList(hazards)}.`,
          // A wrong word could hurt somebody, so the app's own advice stands.
          noAiAdvice: true,
          watchedCells: { hazards: hazards.join(", ") },
        },
      ]
}

const numberIn = (text: string | undefined) =>
  text === undefined || text.trim() === "" ? undefined : Number(text)

// Whether a row with limits of its own sets a variable of P5, which the Why names by its ID
// or its name, to a value outside its alarms.
function isOutsideP5(
  suggestion: CandidateSuggestion,
  sent: SentAnswers
): boolean {
  const { cells = {} } = sentRowOf(suggestion, sent) ?? {}
  const target = numberIn(cells.target)

  const named = otherRowsOf(sent, CONTROL_LIMITS, VARIABLES).filter(
    ({ key, cells: limit }) =>
      namesWhole(suggestion.reason, key) ||
      namesWhole(suggestion.reason, limit.variable ?? "")
  )

  return (
    cells.from === OWN_LIMITS &&
    target !== undefined &&
    named.length > 0 &&
    named.every(({ cells: limit }) => {
      const low = numberIn(limit.lowAlarm)
      const high = numberIn(limit.highAlarm)

      return (
        (low !== undefined && target < low) ||
        (high !== undefined && target > high)
      )
    })
  )
}

const settingsAiCheck: ScreenAiCheck = {
  toolId: PARAMS_AND_SAFETY,
  tables: {
    [PARAMETERS]: {
      sent: [
        "id",
        "sop",
        "from",
        "variable",
        "name",
        "unit",
        "target",
        "lowest",
        "highest",
        "instruments",
        "gauge",
        "frequency",
      ],
      editable: [],
    },
    [SAFETY]: {
      sent: [
        "id",
        "sop",
        "hazard",
        "ppe",
        "isolation",
        "preStart",
        "hazards",
        "verified",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: SCOPE_AND_TWI,
      tables: { [SOPS]: ["id", "name"], [STEPS]: ["id", "sop", "step"] },
    },
    {
      toolId: CONTROL_LIMITS,
      tables: {
        [VARIABLES]: [
          "id",
          "variable",
          "unit",
          "target",
          "lowAlarm",
          "highAlarm",
        ],
      },
    },
    {
      toolId: HAZOP_MATRIX,
      tables: { [HAZARDS]: ["id", "node", "deviation", "causeConsequence"] },
    },
  ],
  alsoSent: ({ values, around }) => ({
    results: [
      workedColumns(parameters.field, {
        values,
        worked: settingsValues(values, around),
      }),
      {
        title: "Limits of P5",
        // As P7.2 holds them. None for a project with no P5.
        rows: controlVariablesOf(around.records[PARAMS_AND_SAFETY]).map(
          ({ id, unit, lowAlarm: low, highAlarm: high }) => ({
            heading: id,
            entries: [
              { label: "Allowed Range", value: rangeText({ low, high, unit }) },
            ],
          })
        ),
      },
    ],
  }),
  kinds: [PROTECTION_DOES_NOT_FIT, NOT_LIMIT_OF_P5],
  refusedWords: NEVER_SAFE,
  instructions: `Review the settings, the protective equipment (PPE) and the lock-out (LOTO) of the work instructions of a process line. Write notes only; never propose cell changes. Never state that anything is safe.
- ${PROTECTION_DOES_NOT_FIT} (on ${SAFETY}, cell ppe): flag Mandatory PPE that does not protect against the hazard of its row.
- ${NOT_LIMIT_OF_P5} (on ${PARAMETERS}, cell target): only when the context has rows of ${VARIABLES}. Flag a row whose Limits From is ${OWN_LIMITS} when it sets one of those variables to a Target below its Low Alarm or above its High Alarm. Name that one variable by its ID in why.`,
  sentText:
    "The settings and safety checks, without the drawing, the names of the work instructions, and the limits and hazards of P5 if the project has them, are sent to Anthropic, an AI service.",
  warnings: { find: settingsWarnings },
  checkSuggestion(suggestion, { sent, isWhyRefused }) {
    if (suggestion.kind === PROTECTION_DOES_NOT_FIT) {
      return isOnCell(suggestion, SAFETY, "ppe") ? "keep" : "drop"
    }

    return suggestion.kind === NOT_LIMIT_OF_P5 &&
      isOnCell(suggestion, PARAMETERS, "target") &&
      !isWhyRefused &&
      isOutsideP5(suggestion, sent)
      ? "keep"
      : "drop"
  },
}

export const kinds03G = {
  [HAZARD_WITHOUT_CHECK]: {
    name: "Hazard without a safety check",
    fallback:
      "Add the protection and the lock-out for this hazard to an instruction.",
    noteOnly: true,
  },
  [PROTECTION_DOES_NOT_FIT]: {
    name: "Protection does not fit the hazard",
    fallback: "This does not protect against the hazard of this row.",
    noteOnly: true,
  },
  [NOT_LIMIT_OF_P5]: {
    name: "Not the limit of P5",
    fallback: "P5 has another limit for this. Pick P5 instead.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds03G,
  screens: {
    [SCOPE_AND_TWI]: scopeAiCheck,
    [PARAMS_AND_SAFETY]: settingsAiCheck,
  },
}
