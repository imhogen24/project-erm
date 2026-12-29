import type {
  AlsoSent,
  AnsweredSuggestion,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { workedCellsOf } from "@/lib/ai-worked-cells"
import {
  calibrationOf,
  errorLimitText,
  percentText,
  simulationValues,
} from "@/lib/des-simulation"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
import { DES_SIMULATION } from "@/lib/tool-id"

import { CALIBRATION, calibrationTable, scenarios } from "./des-tables"

// AI-04 rules for P6.3 DES Calibration & Sim, on both process routes. The errors are those
// of the screen and of CHK-05.

export const SIMULATION_OFF = "simulation_off"

export const BASELINE_NOT_MEASURED = "baseline_not_measured"

const simulationWarnings = ({
  values,
  around: { limits },
}: ScreenAnswers): ScreenWarning[] =>
  calibrationOf(values, limits).rows.flatMap(
    ({ id, error, passes }): ScreenWarning[] =>
      passes === false
        ? [
            {
              kind: SIMULATION_OFF,
              place: {
                type: "rowCell",
                field: CALIBRATION,
                rowId: id,
                column: "simulated",
              },
              key: id,
              sentence: `${id} is ${percentText(error)} off. The limit is ${errorLimitText(limits)}.`,
            },
          ]
        : []
  )

function simulationAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const worked = simulationValues(values, around)
  const target = around.limits.target_throughput

  return {
    results: [
      workedCellsOf(calibrationTable, values, worked),
      workedCellsOf(scenarios.field, values, worked),
    ],
    limits: [
      {
        label: "Simulation error limit",
        value: `At most ${errorLimitText(around.limits)}`,
      },
      {
        label: "Target throughput",
        value:
          target === null
            ? NOT_SET
            : withUnit(limitOf("target_throughput"), target),
      },
    ],
  }
}

const practiceOnSources = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables[CALIBRATION] ?? []).flatMap(
    ({ key, cells: { source = "" } }) =>
      /\bguess\b/i.test(source)
        ? [
            {
              kind: BASELINE_NOT_MEASURED,
              mode: "note" as const,
              table: CALIBRATION,
              row: key,
              secondRow: null,
              cells: [{ cell: "source", value: null }],
              why: "",
              quote: source,
            },
          ]
        : []
  )

export const kinds03F = {
  [SIMULATION_OFF]: {
    name: "Simulation is off",
    fallback:
      "Compare the times and the buffer sizes in the model with those on the floor.",
    noteOnly: true,
  },
  [BASELINE_NOT_MEASURED]: {
    name: "Baseline was not measured",
    fallback:
      "A simulation can only be judged against measured or design data.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

const simulationAiCheck: ScreenAiCheck = {
  toolId: DES_SIMULATION,
  tables: {
    [CALIBRATION]: {
      sent: ["id", "metric", "unit", "baseline", "source", "simulated"],
      editable: [],
    },
    [scenarios.field.key]: {
      sent: [
        "id",
        "configuration",
        "throughput",
        "utilization",
        "leadTime",
        "recommendation",
      ],
      editable: [],
    },
  },
  alsoSent: simulationAlsoSent,
  kinds: [BASELINE_NOT_MEASURED],
  instructions: `Review where the baselines of a simulation come from. Write notes only; never propose cell changes.
- baseline_not_measured (on calibration, cell source): flag a Source of the Baseline that says somebody guessed, estimated from memory or assumed the number. A time study, a count, a timed run, a logbook and a value stream map are measured. For a new line, design data such as a mass balance or a supplier's datasheet is no guess. Quote the words that say it was guessed.
- For a simulation that is off in <warnings>, say which time, queue or buffer of the model to compare with the floor, from its metric.`,
  sentText:
    "The calibration with its sources, errors and limit, and the scenarios with their target are sent to Anthropic, an AI service.",
  practice: practiceOnSources,
  warnings: { find: simulationWarnings },
  checkSuggestion: ({ kind, tableKey, held }) =>
    kind === BASELINE_NOT_MEASURED &&
    tableKey === CALIBRATION &&
    "source" in held
      ? "keep"
      : "drop",
}

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds03F,
  screens: { [DES_SIMULATION]: simulationAiCheck },
}
