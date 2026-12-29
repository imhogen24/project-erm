import type {
  AlsoSent,
  AnsweredSuggestion,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
  SentRow,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { isNoteOn } from "@/lib/ai-note-place"
import { tableOf } from "@/lib/gate"
import { textIn } from "@/lib/proto-kit"
import { RISK_AND_GO_NO_GO, SUBSYSTEMS_AND_TRL } from "@/lib/tool-id"

import { rowStates } from "../settled-tables"
import { gapOf } from "./feasibility"
import {
  CRITICAL_SCORE,
  isCriticalRisk,
  OPEN_CRITICAL,
  ratingIn,
  risks,
  scoreOf,
} from "./risk-tables"
import { gaps, levelIn, subsystems } from "./subsystem-tables"

// AI-04 on P5.2 and P5.4: parts that are not ready and risks nobody acts on. The verdict
// and the five points behind it are never sent.

export const NOT_READY_NO_TEST = "not_ready_no_test"

export const CRITICAL_RISK_OPEN = "critical_risk_open"

export const DOES_NOT_SETTLE_GAP = "does_not_settle_gap"

export const NOT_ENGINEERED_PLAN = "not_engineered_plan"

export const SCORE_FALLS_WITHOUT_REASON = "score_falls_without_reason"

const SUBSYSTEMS = subsystems.field.key

const GAPS = gaps.field.key

const RISKS = risks.field.key

// Tested in a laboratory at most, so nothing says yet that it works in use.
const HIGHEST_UNREADY_LEVEL = 4

const EXPERIMENT = "P6 Exp Test"

const REFUSED_WORDS = ["winner", "wins", "best", "better", "recommend"] as const

const NEVER_SAY = `Write notes only; never propose cell changes. Never say whether the project is feasible.`

function subsystemWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const states = rowStates(subsystems, values, around.records)

  return tableOf(values, SUBSYSTEMS).flatMap((row, index) => {
    const { id, isFinished } = states[index]!
    const level = levelIn(row, "current")
    const path = textIn(row, "path")

    return id !== "" &&
      isFinished &&
      level !== undefined &&
      level <= HIGHEST_UNREADY_LEVEL &&
      path !== EXPERIMENT
      ? [
          {
            kind: NOT_READY_NO_TEST,
            place: {
              type: "rowCell",
              field: SUBSYSTEMS,
              rowId: id,
              column: "path",
            },
            key: id,
            sentence: `${id} is at TRL ${level}, and its path is ${path}.`,
          },
        ]
      : []
  })
}

const subsystemsAlsoSent = ({ values }: ScreenAnswers): AlsoSent => ({
  results: [
    {
      title: subsystems.field.label,
      rows: tableOf(values, SUBSYSTEMS).flatMap((row) => {
        const id = textIn(row, "id")

        return id === ""
          ? []
          : [
              {
                heading: id,
                entries: [{ label: "TRL Gap", value: gapOf(row)?.toString() }],
              },
            ]
      }),
    },
  ],
})

const subsystemsAiCheck: ScreenAiCheck = {
  toolId: SUBSYSTEMS_AND_TRL,
  tables: {
    [SUBSYSTEMS]: {
      sent: ["id", "name", "function", "current", "target", "supply", "path"],
      editable: [],
    },
    [GAPS]: {
      sent: ["id", "linked", "uncertainty", "impact", "activity", "status"],
      editable: [],
    },
  },
  alsoSent: subsystemsAlsoSent,
  kinds: [DOES_NOT_SETTLE_GAP],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the parts of the solution and how the team will settle what it does not know yet. ${NEVER_SAY}
- ${DOES_NOT_SETTLE_GAP} (on ${GAPS}, cells activity and uncertainty): the Resolution Activity does not answer the technical uncertainty of its row. Leave secondRow null.
- For ${NOT_READY_NO_TEST} warnings in <warnings>, advise which experiment in P6 would show that the part works.`,
  sentText:
    "The subsystems and the evidence gaps (without owners) are sent to Anthropic, an AI service.",
  warnings: { find: subsystemWarnings },
  checkSuggestion: (suggestion) =>
    isNoteOn(suggestion, {
      table: GAPS,
      on: ["activity"],
      with: ["uncertainty"],
    })
      ? "keep"
      : "drop",
}

const riskWarnings = ({ values }: ScreenAnswers): ScreenWarning[] =>
  tableOf(values, RISKS).flatMap((row) => {
    const id = textIn(row, "id")

    if (id === "" || !isCriticalRisk(row)) {
      return []
    }

    const why =
      row.status === OPEN_CRITICAL
        ? `its status is ${OPEN_CRITICAL}`
        : `${scoreOf(row, "postS", "postL")} after the plan`

    return [
      {
        kind: CRITICAL_RISK_OPEN,
        // One place for both reasons, so the warning stays while one gives way to the other.
        place: {
          type: "rowCell",
          field: RISKS,
          rowId: id,
          column: "status",
        },
        key: id,
        sentence: `${id} is a critical risk: ${why}.`,
      },
    ]
  })

const risksAlsoSent = ({ values }: ScreenAnswers): AlsoSent => ({
  results: [
    {
      title: risks.field.label,
      rows: tableOf(values, RISKS).flatMap((row) => {
        const id = textIn(row, "id")

        return id === ""
          ? []
          : [
              {
                heading: id,
                entries: [
                  {
                    label: "Init Score",
                    value: scoreOf(row, "initS", "initL")?.toString(),
                  },
                  {
                    label: "Resid Score",
                    value: scoreOf(row, "postS", "postL")?.toString(),
                  },
                ],
              },
            ]
      }),
    },
  ],
})

const RATINGS = ["initS", "initL", "postS", "postL"] as const

// The ratings of a risk as they were sent, as numbers again.
const ratingsIn = ({ cells }: SentRow) =>
  Object.fromEntries(RATINGS.map((key) => [key, Number(cells[key])]))

const practiceOnRisks = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables[RISKS] ?? []).flatMap(({ key, cells }) => {
    const plan = cells.mitigation ?? ""

    return /\bcareful\b/i.test(plan)
      ? [
          {
            kind: NOT_ENGINEERED_PLAN,
            mode: "note" as const,
            table: RISKS,
            row: key,
            secondRow: null,
            cells: [{ cell: "mitigation", value: null }],
            why: kinds04E[NOT_ENGINEERED_PLAN].fallback,
            quote: plan,
          },
        ]
      : []
  })

const risksAiCheck: ScreenAiCheck = {
  toolId: RISK_AND_GO_NO_GO,
  tables: {
    [RISKS]: {
      sent: [
        "id",
        "area",
        "subsystem",
        "failureMode",
        "initS",
        "initL",
        "mitigation",
        "postS",
        "postL",
        "status",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: SUBSYSTEMS_AND_TRL,
      tables: { [SUBSYSTEMS]: ["id", "name", "function"] },
    },
  ],
  alsoSent: risksAlsoSent,
  kinds: [NOT_ENGINEERED_PLAN, SCORE_FALLS_WITHOUT_REASON],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the risks and what the team plans against them. A score is severity times likelihood, before and after the plan. ${NEVER_SAY}
- ${NOT_ENGINEERED_PLAN} (on ${RISKS}, cell mitigation only): the plan of a risk with an Init Score of ${CRITICAL_SCORE} or more relies on care, luck or a promise, and names no part, test or limit. Leave secondRow null.
- ${SCORE_FALLS_WITHOUT_REASON} (on ${RISKS}, cells postS or postL, and mitigation): Post S is lower than Init S, or Post L lower than Init L, and nothing in the plan acts on it. Leave secondRow null.
- For ${CRITICAL_RISK_OPEN} warnings in <warnings>, advise a change of the design that makes the failure less likely or less harmful.`,
  sentText:
    "The risks with their plans and scores, and the names and functions of the subsystems, are sent to Anthropic, an AI service.",
  warnings: { find: riskWarnings },
  practice: practiceOnRisks,
  checkSuggestion(suggestion, { sent }) {
    const row = sent.screen.tables[RISKS]?.find(
      ({ key }) => key === suggestion.rowId
    )

    if (!row) {
      return "drop"
    }

    const ratings = ratingsIn(row)

    if (suggestion.kind === NOT_ENGINEERED_PLAN) {
      const initial = scoreOf(ratings, "initS", "initL")

      return isNoteOn(suggestion, { table: RISKS, on: ["mitigation"] }) &&
        initial !== undefined &&
        initial >= CRITICAL_SCORE
        ? "keep"
        : "drop"
    }

    const falls = (after: "postS" | "postL", before: "initS" | "initL") => {
      const from = ratingIn(ratings, before)
      const to = ratingIn(ratings, after)

      return from !== undefined && to !== undefined && to < from
    }

    return isNoteOn(suggestion, {
      table: RISKS,
      on: ["postS", "postL"],
      with: ["mitigation"],
    }) &&
      (!("postS" in suggestion.held) || falls("postS", "initS")) &&
      (!("postL" in suggestion.held) || falls("postL", "initL"))
      ? "keep"
      : "drop"
  },
}

export const kinds04E = {
  [NOT_READY_NO_TEST]: {
    name: "Not ready, and no test planned",
    fallback: "Plan an experiment for it in P6.",
    noteOnly: true,
  },
  [CRITICAL_RISK_OPEN]: {
    name: "Critical risk open",
    fallback: "Change the design so that it is less likely or does less harm.",
    noteOnly: true,
  },
  [DOES_NOT_SETTLE_GAP]: {
    name: "Does not settle the gap",
    fallback: "This activity does not answer the question of the gap.",
    noteOnly: true,
  },
  [NOT_ENGINEERED_PLAN]: {
    name: "Not an engineered plan",
    fallback:
      "This relies on people being careful. Name a part, a test or a limit.",
    noteOnly: true,
  },
  [SCORE_FALLS_WITHOUT_REASON]: {
    name: "Score falls without a reason",
    fallback: "The plan does not say why this goes down.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds04E,
  screens: {
    [SUBSYSTEMS_AND_TRL]: subsystemsAiCheck,
    [RISK_AND_GO_NO_GO]: risksAiCheck,
  },
}
