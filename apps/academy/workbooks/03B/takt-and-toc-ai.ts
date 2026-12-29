import { z } from "zod"

import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { workedCellsOf } from "@/lib/ai-worked-cells"
import { tableOf } from "@/lib/gate"
import { taktTotals, tocFindingsOf } from "@/lib/toc-analysis"
import { CAPACITY_BASIS, TAKT_AND_TOC, TIME_STUDY } from "@/lib/tool-id"

import { trialKeys } from "./columns"
import {
  BOTTLENECK,
  DOWNSTREAM_SYMPTOM,
  findingsTable,
  SECONDARY_CONSTRAINT,
  taktColumns,
  WITHIN_TAKT,
} from "./toc-columns"

// AI-04 rules for P2.3 Takt vs Cycle & TOC. The times and the status are those the screen
// shows for each station.

export const OVER_TAKT_UNEXPLAINED = "over_takt_unexplained"

export const NOT_A_CONSTRAINT = "not_a_constraint"

export const IS_A_SYMPTOM = "is_a_symptom"

const TAKT = "takt"

const text = z.string().trim().catch("")

// The station rows as they read on the screen.
function stationRowsOf({ values, around }: ScreenAnswers) {
  const worked = tableOf(taktTotals(values, around), TAKT)

  return tableOf(values, TAKT).flatMap((row, index) => {
    const id = text.parse(row.id)
    const shown = worked[index]

    return id === ""
      ? []
      : [
          {
            id,
            cycle: text.parse(shown?.cycle),
            takt: text.parse(shown?.takt),
            status: text.parse(shown?.status),
          },
        ]
  })
}

function taktAndTocWarnings(input: ScreenAnswers): ScreenWarning[] {
  const stations = stationRowsOf(input)

  const { rows: findings } = tocFindingsOf({
    ...input.around.records,
    [TAKT_AND_TOC]: input.values,
  })

  const named = new Set(findings.map(({ station }) => station))

  return [
    ...stations.flatMap(({ id, cycle, takt, status }): ScreenWarning[] =>
      status === BOTTLENECK && !named.has(id)
        ? [
            {
              kind: OVER_TAKT_UNEXPLAINED,
              place: {
                type: "rowCell",
                field: TAKT,
                rowId: id,
                column: "status",
              },
              key: id,
              sentence: `${id} takes ${cycle} min, above the takt of ${takt} min, and no finding names it.`,
            },
          ]
        : []
    ),
    ...findings.flatMap(({ id, station, classification }): ScreenWarning[] => {
      const found = stations.find((each) => each.id === station)

      return id !== "" &&
        classification === SECONDARY_CONSTRAINT &&
        found?.status === WITHIN_TAKT
        ? [
            {
              kind: NOT_A_CONSTRAINT,
              place: {
                type: "rowCell",
                field: findingsTable.key,
                rowId: id,
                column: "classification",
              },
              key: id,
              sentence: `${id} calls ${station} a secondary constraint. It takes ${found.cycle} min, within the takt of ${found.takt} min.`,
            },
          ]
        : []
    }),
  ]
}

const taktAndTocAlsoSent = ({ values, around }: ScreenAnswers): AlsoSent => ({
  results: [
    workedCellsOf(
      {
        key: TAKT,
        label: "Takt time vs. effective cycle time",
        columns: taktColumns,
      },
      values,
      taktTotals(values, around)
    ),
  ],
})

export const taktAndTocKinds = {
  [OVER_TAKT_UNEXPLAINED]: {
    name: "Over takt, and not explained",
    fallback: "Look at what holds this station up, and add a finding.",
    noteOnly: true,
  },
  [NOT_A_CONSTRAINT]: {
    name: "Not a constraint",
    fallback:
      "A station within takt often only waits for another. Check what it waits for.",
    noteOnly: true,
  },
  [IS_A_SYMPTOM]: {
    name: "This is a symptom",
    fallback: "The text says that another station causes this.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// Whether a text has these words whole, so WS-1 is not in WS-10.
const hasWords = (said: string, words: string) =>
  words !== "" &&
  new RegExp(
    `(?<![\\p{L}\\p{N}_-])${escaped(words)}(?![\\p{L}\\p{N}_-])`,
    "iu"
  ).test(said)

export const taktAndTocAiCheck: ScreenAiCheck = {
  toolId: TAKT_AND_TOC,
  tables: {
    [TAKT]: { sent: ["id", "queue"], editable: [] },
    [findingsTable.key]: {
      sent: [
        "id",
        "phenomenon",
        "station",
        "classification",
        "rootCause",
        "gain",
        "targetPhase",
        "verified",
      ],
      editable: [],
      rowLinks: { station: [{ toolId: CAPACITY_BASIS, table: "stations" }] },
    },
  },
  otherScreens: [
    {
      toolId: CAPACITY_BASIS,
      tables: { stations: ["id", "name", "setup", "downtime"] },
    },
    { toolId: TIME_STUDY, tables: { trials: ["id", ...trialKeys] } },
  ],
  alsoSent: taktAndTocAlsoSent,
  kinds: [IS_A_SYMPTOM],
  instructions: `Review the findings against the station times and the queues. Write notes only; never propose cell changes.
- is_a_symptom (on findings, cell classification only): flag a finding that is not a Downstream Symptom when its Root Cause Explanation, or the Queue / WIP Observed of its station, says that the station waits for, is starved by or is blocked by another station. Quote the words that name the other station, with its WS ID.
- For a station over takt in <warnings>, say what to look at from its queue, trials, setup and downtime. For one that is no constraint, say which station it may wait for.`,
  sentText:
    "The stations with their times, takt and queues, the timed trials and the findings are sent to Anthropic, an AI service.",
  warnings: { find: taktAndTocWarnings },
  checkSuggestion({ kind, tableKey, rowId, held, quote }, { sent }) {
    const finding = (sent.screen.tables[findingsTable.key] ?? []).find(
      ({ key }) => key === rowId
    )

    if (
      kind !== IS_A_SYMPTOM ||
      tableKey !== findingsTable.key ||
      !("classification" in held) ||
      !finding ||
      finding.cells.classification === DOWNSTREAM_SYMPTOM
    ) {
      return "drop"
    }

    const stations = sent.otherScreens[CAPACITY_BASIS]?.tables.stations ?? []

    return stations.some(
      ({ key, cells: { name = "" } }) =>
        !hasWords(finding.cells.station ?? "", key) &&
        (hasWords(quote, key) || hasWords(quote, name))
    )
      ? "keep"
      : "drop"
  },
}
