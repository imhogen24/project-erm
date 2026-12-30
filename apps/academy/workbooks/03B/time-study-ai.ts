import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { workedCellsOf } from "@/lib/ai-worked-cells"
import { isTooFast, performanceText, studyTotals } from "@/lib/capacity-screens"
import { percentText } from "@/lib/process-steps"
import {
  amountText,
  isBelowTargetOee,
  targetOeeText,
  timedLine,
  type TimedStation,
} from "@/lib/timed-line"
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"

import { oeeColumns, trialColumns, trialKeys } from "./columns"

// AI-04 rules for P2.2 Time Study & OEE. Every number comes from `timedLine`, as those of
// the screen and of CHK-02 do.

export const NO_SETUP_TIME = "no_setup_time"

export const NO_BATCH_LOST = "no_batch_lost"

export const FASTER_THAN_POSSIBLE = "faster_than_possible"

export const WEAKEST_STATION = "weakest_station"

const TRIALS = "trials"

const OEE = "oee"

const at = (field: string, rowId: string, column: string) => ({
  type: "rowCell" as const,
  field,
  rowId,
  column,
})

// The first of the three parts of an OEE with the lowest share.
function lowestPartOf({ availability, performance, quality }: TimedStation) {
  const [lowest] = [
    { name: "availability", share: availability ?? 0 },
    { name: "performance", share: performance ?? 0 },
    { name: "quality", share: quality ?? 0 },
  ].toSorted((one, other) => one.share - other.share)

  return lowest!
}

function timeStudyWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const { limits } = around

  const { stations, figures } = timedLine({
    ...around.records,
    [TIME_STUDY]: values,
  })

  const known = stations.filter(({ id }) => id !== "")

  const withoutSetup = known.flatMap(
    ({ id, mean, setup }): ScreenWarning[] =>
      mean !== undefined && setup === 0
        ? [
            {
              kind: NO_SETUP_TIME,
              place: at(TRIALS, id, "mean"),
              key: id,
              sentence: `${id} has no setup time.`,
            },
          ]
        : []
  )

  const onOee = known.flatMap((station): ScreenWarning[] => {
    const { id, batchesRun, quality, performance } = station
    const batches = amountText(batchesRun)

    return [
      ...(quality === 100
        ? [
            {
              kind: NO_BATCH_LOST,
              place: at(OEE, id, "goodBatches"),
              key: id,
              sentence: `${id} lost no batch: ${batches} of ${batches} were good.`,
            },
          ]
        : []),
      ...(isTooFast(station)
        ? [
            {
              kind: FASTER_THAN_POSSIBLE,
              place: at(OEE, id, "ideal"),
              key: id,
              sentence: `${id} has a performance of ${performanceText(performance ?? 0)}.`,
            },
          ]
        : []),
    ]
  })

  // As CHK-02 has it: nothing until every station has an OEE.
  const lowest = figures.lowestOee
  const weakest = known.find(({ id }) => id === lowest?.ids[0])

  if (!lowest || !weakest || !isBelowTargetOee(lowest.value, limits)) {
    return [...withoutSetup, ...onOee]
  }

  const { id } = weakest
  const part = lowestPartOf(weakest)

  return [
    ...withoutSetup,
    ...onOee,
    {
      kind: WEAKEST_STATION,
      place: at(OEE, id, "oee"),
      key: id,
      sentence: `${id} has the lowest OEE, ${percentText(lowest.value)}. The target is ${targetOeeText(limits)}. Its lowest part is ${part.name}, ${percentText(part.share)}.`,
    },
  ]
}

function timeStudyAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const worked = studyTotals(values, around)

  return {
    results: [
      workedCellsOf(
        {
          key: TRIALS,
          label: "Stopwatch cycle-time study",
          columns: trialColumns,
        },
        values,
        worked
      ),
      workedCellsOf(
        { key: OEE, label: "Downtime-inclusive OEE", columns: oeeColumns },
        values,
        worked
      ),
    ],
    limits: [{ label: "Target OEE", value: targetOeeText(around.limits) }],
  }
}

export const timeStudyKinds = {
  [NO_SETUP_TIME]: {
    name: "No setup time",
    fallback: "Watch one change of batch, and time it.",
    noteOnly: true,
  },
  [NO_BATCH_LOST]: {
    name: "No batch lost",
    fallback: "Check that rejected batches were counted.",
    noteOnly: true,
  },
  [FASTER_THAN_POSSIBLE]: {
    name: "Faster than possible",
    fallback: "The ideal cycle is too long, or batches were counted twice.",
    noteOnly: true,
  },
  [WEAKEST_STATION]: {
    name: "Weakest station",
    fallback: "Start with its lowest part.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const timeStudyAiCheck: ScreenAiCheck = {
  toolId: TIME_STUDY,
  tables: {
    [TRIALS]: { sent: ["id", ...trialKeys], editable: [] },
    [OEE]: {
      sent: ["id", "loss", "ideal", "batchesRun", "goodBatches"],
      editable: [],
    },
    limitations: {
      sent: [
        "id",
        "stations",
        "limitation",
        "impact",
        "mitigation",
        "isLogged",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: CAPACITY_BASIS,
      tables: { stations: ["id", "name", "setup"] },
    },
  ],
  alsoSent: timeStudyAlsoSent,
  // The app finds what stands out here. The AI looks for nothing of its own.
  kinds: [],
  instructions:
    "Times are in minutes for one batch. OEE is availability times performance times quality. For a station without setup time, say from its name what is changed or cleaned between batches. For one that lost no batch, say what a rejected batch would look like there. For one faster than possible, compare its ideal cycle with its trials. For the weakest station, say what to look at in its lowest part, and use a data limitation that names it.",
  sentText:
    "The timed trials, OEE figures and data limitations (without owners), the target OEE and the stations of Capacity Basis are sent to Anthropic, an AI service.",
  warnings: { find: timeStudyWarnings },
}
