import { picksOf } from "@imhogen/engine/fields/multi-pick"

import type {
  AnsweredSuggestion,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { NEVER_SAFE, sentRowOf, workedColumns } from "@/lib/ai-rule-parts"
import { textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"
import { inUnit, targetText } from "@/lib/spec-targets"
import { isRowStarted } from "@/lib/started-rows"
import { PROOF_AND_BOUNDARY, TRIAL_LOG } from "@/lib/tool-id"

import { isNoteAt } from "../note-place"
import { YES } from "../settled-tables"
import { boundaries, criteria } from "./proof-tables"
import {
  CRITICAL,
  issuesTable,
  readingsGrid,
  trialsTable,
  VALUE,
} from "./trial-tables"
import { pocIssuesOf, pocTrialsOf, trialValues } from "./trial-values"

// The AI helper of 04G: Proof & Boundary (04G-P7.1) and Trial Execution Log (04G-P7.4).
// It never proposes a reading or a result.
// Pure functions: runs in the browser and on the server, never imports server/.

export const TRIAL_FAILED = "trial_failed"

export const ISSUE_STILL_OPEN = "issue_still_open"

export const MORE_THAN_A_RIG = "more_than_a_rig_can_prove"

export const DOES_NOT_FIX_CAUSE = "does_not_fix_cause"

export const SWITCH_OFF = "Switch the rig off. Repair it and inspect it again."

// A wrong word could hurt somebody, so the AI is not asked and the app's own words stand.
const NO_AI = { advice: SWITCH_OFF, noAiAdvice: true }

const BOUNDARIES = boundaries.field.key

const CRITERIA = criteria.field.key

const FULL_PLANT = /\bfull\s+plant\b/i

// One note for each text with the words "full plant".
const practiceOnProof = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables[BOUNDARIES] ?? []).flatMap(({ key, cells }) => {
    const [quote] = FULL_PLANT.exec(cells.proves ?? "") ?? []

    return quote === undefined
      ? []
      : [
          {
            kind: MORE_THAN_A_RIG,
            mode: "note" as const,
            table: BOUNDARIES,
            row: key,
            secondRow: null,
            cells: [{ cell: "proves", value: null }],
            why: kinds04G[MORE_THAN_A_RIG].fallback,
            quote,
          },
        ]
  })

const proofAiCheck: ScreenAiCheck = {
  toolId: PROOF_AND_BOUNDARY,
  tables: {
    [BOUNDARIES]: {
      sent: [
        "id",
        "element",
        "proves",
        "excludes",
        "fidelity",
        "route",
        "creep",
        "status",
      ],
      editable: [],
    },
    [CRITERIA]: {
      sent: [
        "id",
        "criterion",
        "kind",
        "refs",
        "protocol",
        "aim",
        "comparison",
        "target",
        "upTo",
        "unit",
        "locked",
      ],
      editable: [],
    },
  },
  kinds: [MORE_THAN_A_RIG],
  restsOn: { [MORE_THAN_A_RIG]: { row: ["creep"] } },
  refusedWords: NEVER_SAFE,
  instructions: `Review what a small test rig, the proof of concept, must prove. Write notes only; never propose a target, a result or any other cell change. Never state that anything is safe.
- ${MORE_THAN_A_RIG} (on ${BOUNDARIES}, cell proves): Scope Creep? is No, and What PoC Must Prove asks for full size, long running or a finished product. A small rig proves only the principle. Quote the words that ask for it.`,
  sentText:
    "The scope boundaries and the demonstration criteria are sent to Anthropic, an AI service.",
  practice: practiceOnProof,
  // The phase says so already where Scope Creep? is on Yes.
  checkSuggestion: (suggestion, { sent }) =>
    isNoteAt(suggestion, BOUNDARIES, "proves") &&
    sentRowOf(suggestion, sent)?.cells.creep !== YES
      ? "keep"
      : "drop",
}

const lowerFirst = (words: string) =>
  `${words.charAt(0).toLowerCase()}${words.slice(1)}`

// How the ID of an inspection on P7.3 begins.
const INSPECTION = "INSP-"

// Whether a wrong word about an issue could hurt somebody: it is Critical, nobody said yet
// how bad it is, or it names an inspection, also one that is no longer on P7.3.
const mayHurt = ({ impact = "", links }: { impact?: string; links?: string }) =>
  impact === "" ||
  impact === CRITICAL ||
  picksOf(links).some((id) => id.startsWith(INSPECTION))

// By the results that CHK-08 counts, and the issues that CHK-09 does.
function trialWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const records = { ...around.records, [TRIAL_LOG]: values }
  const issueRows = tableOf(values, issuesTable.key)

  const failed = pocTrialsOf(records).flatMap(({ id, missed }) =>
    id === ""
      ? []
      : missed.map(
          ({
            id: criterion,
            reading,
            target,
            unit,
            isSafety,
          }): ScreenWarning => ({
            kind: TRIAL_FAILED,
            place: {
              type: "gridCell",
              field: readingsGrid.key,
              itemId: criterion,
              rowId: id,
              column: VALUE,
            },
            key: `${id} ${criterion}`,
            sentence: `${id} does not meet ${criterion}: ${inUnit(reading, unit)}, ${lowerFirst(targetText(target))}.`,
            ...(isSafety && NO_AI),
          })
        )
  )

  const open = pocIssuesOf(records).flatMap(
    ({ id, isClosed }, index): ScreenWarning[] =>
      id === "" || isClosed || !isRowStarted(issuesTable, issueRows[index]!)
        ? []
        : [
            {
              kind: ISSUE_STILL_OPEN,
              place: {
                type: "rowCell",
                field: issuesTable.key,
                rowId: id,
                column: "status",
              },
              key: id,
              sentence: `${id} is open.`,
              ...(mayHurt({
                impact: textOf(issueRows[index]!.impact),
                links: textOf(issueRows[index]!.links),
              }) && NO_AI),
            },
          ]
  )

  return [...failed, ...open]
}

const trialsAiCheck: ScreenAiCheck = {
  toolId: TRIAL_LOG,
  tables: {
    [trialsTable.key]: {
      sent: ["id", "scenario", "criteria", "ran", "trialDate"],
      editable: [],
    },
    [issuesTable.key]: {
      // Without its owner.
      sent: [
        "id",
        "links",
        "observed",
        "modification",
        "retested",
        "impact",
        "status",
      ],
      editable: [],
    },
  },
  grids: { [readingsGrid.key]: { cells: [VALUE] } },
  otherScreens: [
    {
      toolId: PROOF_AND_BOUNDARY,
      tables: {
        [CRITERIA]: [
          "id",
          "criterion",
          "aim",
          "comparison",
          "target",
          "upTo",
          "unit",
        ],
      },
    },
  ],
  alsoSent: ({ values, around }) => ({
    results: [
      workedColumns(trialsTable, {
        values,
        worked: trialValues(values, around),
      }),
    ],
  }),
  kinds: [DOES_NOT_FIX_CAUSE],
  restsOn: { [DOES_NOT_FIX_CAUSE]: { row: ["links", "observed", "impact"] } },
  refusedWords: NEVER_SAFE,
  // Its Why could say what to do instead, beside the app's own words on switching off.
  refusesWhy: (_, at, sent) => {
    const issue = sentRowOf(at, sent)

    return issue !== undefined && mayHurt(issue.cells)
  },
  instructions: `Review the trials of a small test rig and its technical issues. Write notes only; never propose a reading, a result, a status or any other cell change. Never state that anything is safe.
- ${DOES_NOT_FIX_CAUSE} (on ${issuesTable.key}, cell modification): the Corrective Modification has nothing to do with the Observed Issue / Deviation of its row. Quote the modification.
- For ${TRIAL_FAILED} warnings in <warnings>, advise where to look for the cause, from the scenario of that trial, its other readings and the issues. Never say what a reading should be.
- For ${ISSUE_STILL_OPEN} warnings, advise what to repair and to test again before it is closed.`,
  sentText:
    "The trials, their readings and results, the issues without their owners, and the criteria of P7.1 are sent to Anthropic, an AI service.",
  warnings: { find: trialWarnings },
  checkSuggestion: (suggestion) =>
    isNoteAt(suggestion, issuesTable.key, "modification") ? "keep" : "drop",
}

export const kinds04G = {
  [TRIAL_FAILED]: {
    name: "Trial failed",
    fallback: "Find the cause before you change the rig. Then try again.",
    noteOnly: true,
  },
  [ISSUE_STILL_OPEN]: {
    name: "Issue still open",
    fallback: "Repair it, test again, then close it.",
    noteOnly: true,
  },
  [MORE_THAN_A_RIG]: {
    name: "More than a rig can prove",
    fallback:
      "This belongs to the design after this project. Prove only the principle here.",
    noteOnly: true,
  },
  [DOES_NOT_FIX_CAUSE]: {
    name: "Does not fix the cause",
    fallback: "This change does not deal with the issue.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds04G,
  screens: {
    [PROOF_AND_BOUNDARY]: proofAiCheck,
    [TRIAL_LOG]: trialsAiCheck,
  },
}
