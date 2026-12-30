import type {
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { NEVER_SAFE, sentRowOf, workedColumns } from "@/lib/ai-rule-parts"
import { tableOf } from "@/lib/gate"
import { limitOf } from "@/lib/project-limits"
import { inUnit } from "@/lib/spec-targets"
import { DOE_PLAN, PRE_TEST, RAW_TEST_DATA } from "@/lib/tool-id"

import { isNoteAt } from "../note-place"
import { YES } from "../settled-tables"
import { factors, LEVEL, measures, numberOf } from "./doe-tables"
import { isMissed, reachedLevels } from "./missed-levels"
import { checks, uncertainty } from "./pre-test-tables"
import {
  highestText,
  isOver,
  preTestValues,
  uncertaintiesOf,
  uncertaintyLimitText,
} from "./pre-test-values"
import { rawDataValues } from "./raw-data-values"
import { EXCLUDED, log, measured, reached } from "./run-log-table"

// The AI helper of 04F: Pre-Test & Uncertainty (04F-P6.2) and Raw Test Data Log
// (04F-P6.3). It never proposes a measurement or a result.
// Pure functions: runs in the browser and on the server, never imports server/.

export const NOT_EXACT_ENOUGH = "not_exact_enough"

export const LEVEL_NOT_REACHED = "level_not_reached"

export const CHECK_MISSES_TARGET = "does_not_meet_target"

export const LEFT_OUT_FOR_RESULT = "left_out_for_its_result"

const CHECKS = checks.field.key

const UNCERTAINTY = uncertainty.field.key

// " Its larger part is Type B, 0.8.", or nothing when both are the same.
function largerPart(typeA = 0, typeB = 0): string {
  if (typeA === typeB) {
    return ""
  }

  const [name, part] = typeA > typeB ? ["Type A", typeA] : ["Type B", typeB]

  return ` Its larger part is ${name}, ${part}.`
}

// The quantities that CHK-04 names.
function preTestWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const rows = tableOf(values, UNCERTAINTY)

  return uncertaintiesOf(values).flatMap((each, index): ScreenWarning[] => {
    const row = rows[index]!

    return each.isFinished && isOver(each, around.limits)
      ? [
          {
            kind: NOT_EXACT_ENOUGH,
            // The same cell whichever part is the larger one, so it stays one warning.
            place: {
              type: "rowCell",
              field: UNCERTAINTY,
              rowId: each.id,
              column: "typeB",
            },
            key: each.id,
            sentence: `${each.id} has a relative uncertainty of ${highestText([each])}. The limit is ${uncertaintyLimitText(around.limits)}.${largerPart(numberOf(row, "typeA"), numberOf(row, "typeB"))}`,
          },
        ]
      : []
  })
}

const preTestAiCheck: ScreenAiCheck = {
  toolId: PRE_TEST,
  tables: {
    [CHECKS]: {
      sent: [
        "id",
        "item",
        "instruments",
        "reference",
        "target",
        "actual",
        "checkedOn",
        "cleared",
        "notes",
      ],
      editable: [],
    },
    [UNCERTAINTY]: {
      sent: ["id", "quantity", "unit", "nominal", "typeA", "typeB"],
      editable: [],
    },
  },
  alsoSent({ values, around }) {
    const worked = preTestValues(values, around)

    return {
      results: [checks, uncertainty].map(({ field }) =>
        workedColumns(field, { values, worked })
      ),
      limits: [
        {
          label: limitOf("max_relative_uncertainty").name,
          value: uncertaintyLimitText(around.limits),
        },
      ],
    }
  },
  kinds: [CHECK_MISSES_TARGET],
  restsOn: { [CHECK_MISSES_TARGET]: { row: ["target", "cleared"] } },
  refusedWords: NEVER_SAFE,
  instructions: `Review the checks before the first test of an experiment and how exact its measurements are. Write notes only; never propose a reading, a result or any other cell change. Never state that anything is safe.
- ${CHECK_MISSES_TARGET} (on ${CHECKS}, cell actual): Cleared? is Yes, and the Actual Check is outside the Target Spec of its row. Quote the Actual Check.
- For ${NOT_EXACT_ENOUGH} warnings in <warnings>, advise how to make the larger part smaller: Type A comes from the spread of repeated readings, Type B from the instrument. Never say what a value should be.`,
  sentText:
    "The checks without their owners, the uncertainties with their results, and the limit of the project are sent to Anthropic, an AI service.",
  warnings: { find: preTestWarnings },
  checkSuggestion: (suggestion, { sent }) =>
    isNoteAt(suggestion, CHECKS, "actual") &&
    sentRowOf(suggestion, sent)?.cells.cleared === YES
      ? "keep"
      : "drop",
}

const levelWarnings = ({ values, around }: ScreenAnswers): ScreenWarning[] =>
  reachedLevels(values, around).flatMap(
    ({ run, isExcluded, factor, unit, planned, reached: level }) =>
      isExcluded || level === undefined || !isMissed(planned, level)
        ? []
        : [
            {
              kind: LEVEL_NOT_REACHED,
              place: {
                type: "gridCell",
                field: reached.key,
                itemId: factor,
                rowId: run,
                column: LEVEL,
              },
              key: `${run} ${factor}`,
              sentence: `${run} reached ${inUnit(level, unit)} for ${factor}. The plan says ${inUnit(planned, unit)}.`,
            },
          ]
  )

const testDataAiCheck: ScreenAiCheck = {
  toolId: RAW_TEST_DATA,
  tables: {
    [log.key]: {
      sent: [
        "id",
        "date",
        "time",
        "ambient",
        "instruments",
        "replicates",
        "status",
        "why",
      ],
      editable: [],
    },
  },
  grids: { [measured.key]: { cells: [LEVEL] } },
  otherScreens: [
    {
      toolId: DOE_PLAN,
      tables: {
        [factors.field.key]: ["id", "name", "unit"],
        [measures.field.key]: ["id", "name", "unit"],
      },
    },
  ],
  alsoSent({ values, around }) {
    const byRun = Map.groupBy(reachedLevels(values, around), ({ run }) => run)

    return {
      results: [
        workedColumns(log, { values, worked: rawDataValues(values, around) }),
        {
          title: "Levels planned and reached",
          rows: [...byRun].map(([heading, levels]) => ({
            heading,
            entries: levels.flatMap(
              ({ factor, unit, planned, reached: level }) => [
                { label: `${factor} planned`, value: inUnit(planned, unit) },
                {
                  label: `${factor} reached`,
                  value: level === undefined ? undefined : inUnit(level, unit),
                },
              ]
            ),
          })),
        },
      ],
    }
  },
  kinds: [LEFT_OUT_FOR_RESULT],
  restsOn: { [LEFT_OUT_FOR_RESULT]: { row: ["status"] } },
  refusedWords: NEVER_SAFE,
  instructions: `Review the log of the runs of an experiment. Write notes only; never propose a reading, a result, a status or any other cell change. Never state that anything is safe.
- ${LEFT_OUT_FOR_RESULT} (on ${log.key}, cell why): Data Status is ${EXCLUDED}, and Why says the run was left out because of the result that came out, not because something went wrong in it. A power cut or a broken sensor is a good reason to leave a run out: never flag one. Quote the reason.
- For ${LEVEL_NOT_REACHED} warnings in <warnings>, advise what may have kept the run from its planned level, and what to look at before it is run again. Never say what a reading should be.`,
  sentText:
    "The run log, the planned and reached levels, the measurements, and the IDs, names and units of the factors and measures are sent to Anthropic, an AI service.",
  warnings: { find: levelWarnings },
  checkSuggestion: (suggestion, { sent }) =>
    isNoteAt(suggestion, log.key, "why") &&
    sentRowOf(suggestion, sent)?.cells.status === EXCLUDED
      ? "keep"
      : "drop",
}

export const kinds04F = {
  [NOT_EXACT_ENOUGH]: {
    name: "Not exact enough",
    fallback:
      "Type A gets smaller with more readings, Type B with a better instrument.",
    noteOnly: true,
  },
  [LEVEL_NOT_REACHED]: {
    name: "Level not reached",
    fallback: "Run it again at the planned level, or flag the run and say why.",
    noteOnly: true,
  },
  [CHECK_MISSES_TARGET]: {
    name: "Does not meet its target",
    fallback: "The actual value does not meet the target. Check it again.",
    noteOnly: true,
  },
  [LEFT_OUT_FOR_RESULT]: {
    name: "Left out for its result",
    fallback: "A run may only be left out when something went wrong in it.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds04F,
  screens: {
    [PRE_TEST]: preTestAiCheck,
    [RAW_TEST_DATA]: testDataAiCheck,
  },
}
