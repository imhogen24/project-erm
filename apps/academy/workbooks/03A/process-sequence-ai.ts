import { shownIds, type KeptColumn } from "@imhogen/engine/fields/kept-ids"

import type {
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { numberOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"
import { longestWaitsOf } from "@/lib/longest-waits"
import { stepsOf } from "@/lib/process-steps"
import { amountText } from "@/lib/timed-line"
import { PROCESS_SEQUENCE } from "@/lib/tool-id"

import { STORAGE, TRANSPORT, VALUE_ADDED } from "./columns"

// AI-04 rules for P1.3 Process Sequence & VSM. Only finished steps are judged, as in every
// number of the screen.

export const MOVED_AS_VALUE = "moved_as_value"

export const NO_WAITING_TIME = "no_waiting_time"

export const LONGEST_WAITS = "longest_waits"

const STEPS = "steps"

// Its IDs, as `keptId` in columns.ts gives them. Not read from the screen: these rules load
// before the app defines its screens.
const kept: KeptColumn = {
  table: STEPS,
  column: "id",
  prefix: "STP-",
  digits: 2,
  keptIn: "lastStep",
}

function processSequenceWarnings({ values }: ScreenAnswers): ScreenWarning[] {
  const rows = tableOf(values, STEPS)
  // A step that was just added has the ID its save will give it, as the page shows it.
  const ids = shownIds(kept, rows, numberOf(values.lastStep) ?? 0)

  const steps = stepsOf({
    ...values,
    [STEPS]: rows.map((row, index) => ({ ...row, id: ids[index] ?? "" })),
  })

  const longest = longestWaitsOf(steps)

  const onSteps = steps.flatMap(
    ({ id, stepType, valueClass, wait }): ScreenWarning[] => [
      ...((stepType === TRANSPORT || stepType === STORAGE) &&
      valueClass === VALUE_ADDED
        ? [
            {
              kind: MOVED_AS_VALUE,
              place: {
                type: "rowCell" as const,
                field: STEPS,
                rowId: id,
                column: "valueClass",
              },
              key: id,
              sentence: `${id} is ${stepType} and is classed as VA.`,
            },
          ]
        : []),
      ...(wait === 0
        ? [
            {
              kind: NO_WAITING_TIME,
              place: {
                type: "rowCell" as const,
                field: STEPS,
                rowId: id,
                column: "wait",
              },
              key: id,
              sentence: `${id} has a wait of 0 min.`,
            },
          ]
        : []),
    ]
  )

  if (longest.length === 0) {
    return onSteps
  }

  const named = longest
    .map(({ id, wait }) => `${id} ${amountText(wait)} min`)
    .join(", ")

  return [
    ...onSteps,
    {
      kind: LONGEST_WAITS,
      place: { type: "table", field: STEPS },
      key: "waits",
      sentence: `The longest waits at steps without value: ${named}.`,
      watchedCells: Object.fromEntries(
        longest.map(({ id, wait }) => [id, String(wait)])
      ),
    },
  ]
}

export const processSequenceKinds = {
  [MOVED_AS_VALUE]: {
    name: "Moving or storing is no value",
    fallback:
      "Moving and storing do not change the product. Class it as BNVA or NVA.",
    noteOnly: true,
  },
  [NO_WAITING_TIME]: {
    name: "No waiting time",
    fallback: "Time how long a batch waits at this step.",
    noteOnly: true,
  },
  [LONGEST_WAITS]: {
    name: "Longest waits",
    fallback: "Look at these first when you time the stations.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const processSequenceAiCheck: ScreenAiCheck = {
  toolId: PROCESS_SEQUENCE,
  tables: {
    [STEPS]: {
      sent: [
        "id",
        "stage",
        "description",
        "stepType",
        "inputsOutputs",
        "equipment",
        "cycle",
        "wait",
        "valueClass",
      ],
      editable: [],
    },
  },
  // The app finds what stands out here. The AI looks for nothing of its own.
  kinds: [],
  instructions:
    "The steps are in the order of the process, with times in minutes. For a step that moves or stores and is classed as VA, say from its description what it does to the product. For a step with a wait of 0, say where a batch could wait before or after it. For the longest waits, say what the steps around them have in common.",
  sentText:
    "The process steps with their times and classes are sent to Anthropic, an AI service.",
  warnings: { find: processSequenceWarnings },
}
