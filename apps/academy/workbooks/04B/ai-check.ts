import { isWaiting } from "@imhogen/engine/fields/kept-ids"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import type {
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { hasNumber, NEVER_SAFE, workedColumns } from "@/lib/ai-rule-parts"
import { textOf } from "@/lib/cell-values"
import { daysLeftOn, EXPIRED, nextCalDue, VALID } from "@/lib/calibration"
import { tableOf } from "@/lib/gate"
import { counted } from "@/lib/process-map"
import { inUnit } from "@/lib/spec-targets"
import { FIELD_LOG, INSTRUMENT_LOG } from "@/lib/tool-id"

import { isNoteAt } from "../note-place"
import {
  instruments,
  instrumentStates,
  instrumentValues,
} from "./instrument-table"
import { oddReadings } from "./odd-readings"
import {
  planAiCheck,
  planAndSourcesKinds,
  sourceLogAiCheck,
} from "./plan-and-sources-ai"
import { readings } from "./reading-table"

// The AI helper of 04B: Instrument & Cal Log (04B-P2.3) and Field Measurement Log
// (04B-P2.4). It never proposes a reading: data comes from the team's instruments only.
// The rules of P2.1 and P2.2 are in plan-and-sources-ai.ts.
// Pure functions: runs in the browser and on the server, never imports server/.

export const CALIBRATION_RUNS_OUT = "calibration_runs_out_soon"

export const CALIBRATION_RAN_OUT = "calibration_has_run_out"

export const FAR_FROM_OTHERS = "far_from_the_others"

export const OUTSIDE_RANGE = "outside_what_it_can_measure"

export const OTHER_QUANTITY = "not_what_it_measures"

const INSTRUMENTS = instruments.field.key

const READINGS = readings.field.key

// A certificate with fewer days than this on the report date runs out soon.
const SOON_DAYS = 14

// By the statuses that CHK-03 counts.
function instrumentWarnings({ values }: ScreenAnswers): ScreenWarning[] {
  const rows = tableOf(values, INSTRUMENTS)

  return instrumentStates(values).flatMap(
    ({ id, status }, index): ScreenWarning[] => {
      const row = rows[index]!
      const due = nextCalDue(row)
      const left = daysLeftOn(row, values.reportDate)

      if (
        id === "" ||
        isWaiting(id) ||
        due === undefined ||
        left === undefined
      ) {
        return []
      }

      const at = {
        place: {
          type: "rowCell" as const,
          field: INSTRUMENTS,
          rowId: id,
          column: "lastCal",
        },
        key: id,
      }

      if (status === EXPIRED) {
        return [
          {
            ...at,
            kind: CALIBRATION_RAN_OUT,
            sentence: `The calibration of ${id} ran out on ${shownDay(due)}.`,
          },
        ]
      }

      return status === VALID && left < SOON_DAYS
        ? [
            {
              ...at,
              kind: CALIBRATION_RUNS_OUT,
              sentence:
                left === 0
                  ? `${id} has its last day on the report date.`
                  : `${id} has ${counted(left, "day")} left. Its calibration runs out on ${shownDay(due)}.`,
            },
          ]
        : []
    }
  )
}

const instrumentsAiCheck: ScreenAiCheck = {
  toolId: INSTRUMENT_LOG,
  fields: { sent: ["reportDate"], editable: [] },
  tables: {
    [INSTRUMENTS]: {
      // Without the number of the certificate.
      sent: ["id", "name", "lastCal", "interval", "recalibratedAs"],
      editable: [],
    },
  },
  alsoSent({ values }) {
    const worked = instrumentValues(values)

    return {
      results: [
        workedColumns(instruments.field, {
          values,
          worked: {
            [INSTRUMENTS]: tableOf(worked, INSTRUMENTS).map((row) => ({
              ...row,
              nextDue: shownDay(textOf(row.nextDue) ?? ""),
            })),
          },
        }),
      ],
    }
  },
  // The app finds what fails here. The AI looks for nothing of its own.
  kinds: [],
  refusedWords: NEVER_SAFE,
  instructions: `The register of the measuring instruments of a field study. Never state that anything is safe, and never propose a date, a reading or a result.
- For ${CALIBRATION_RUNS_OUT} warnings in <warnings>, advise what to arrange before the next measurements with that instrument.
- For ${CALIBRATION_RAN_OUT} warnings, advise how to calibrate that instrument again, and to repeat what was measured since.`,
  sentText:
    "The report date and the instruments with their calibration, without the certificate numbers, are sent to Anthropic, an AI service.",
  warnings: { find: instrumentWarnings },
}

const readingWarnings = ({ values }: ScreenAnswers): ScreenWarning[] =>
  oddReadings(values).flatMap(({ id, value, unit, median, count }) =>
    isWaiting(id)
      ? []
      : [
          {
            kind: FAR_FROM_OTHERS,
            place: {
              type: "rowCell",
              field: READINGS,
              rowId: id,
              column: "value",
            },
            key: id,
            sentence: `${id} is ${inUnit(value, unit)}. The ${count} readings of this kind lie around ${inUnit(median, unit)}.`,
          },
        ]
  )

// The range, and what it measures, are in the name on Instrument & Cal Log.
const instrumentName = {
  cell: "instrument",
  toolId: INSTRUMENT_LOG,
  table: INSTRUMENTS,
  column: "name",
}

const readingsAiCheck: ScreenAiCheck = {
  toolId: FIELD_LOG,
  tables: {
    [READINGS]: {
      sent: [
        "id",
        "date",
        "time",
        "ambient",
        "instrument",
        "parameter",
        "value",
        "unit",
        "status",
        "settled",
      ],
      editable: [],
    },
  },
  otherScreens: [
    { toolId: INSTRUMENT_LOG, tables: { [INSTRUMENTS]: ["id", "name"] } },
  ],
  kinds: [OUTSIDE_RANGE, OTHER_QUANTITY],
  restsOn: {
    [OUTSIDE_RANGE]: { row: ["instrument", "unit"], linked: [instrumentName] },
    [OTHER_QUANTITY]: { row: ["parameter", "unit"], linked: [instrumentName] },
  },
  refusedWords: NEVER_SAFE,
  instructions: `Review the readings of a field study against the instruments in context. Write notes only; never propose a reading, a result or any other cell change. Never state that anything is safe.
- ${OUTSIDE_RANGE} (on ${READINGS}, cell value): the name of the instrument gives a range, and the Raw Value is outside it. Name the end of that range, as the name gives it, in why. Quote the range.
- ${OTHER_QUANTITY} (on ${READINGS}, cell instrument): the instrument is made for another quantity than the Measured Parameter.
- For ${FAR_FROM_OTHERS} warnings in <warnings>, advise what to look at on the sensor or in the notes of that day. Never say what the reading should be.`,
  sentText:
    "The readings, and the IDs and names of the instruments, are sent to Anthropic, an AI service.",
  warnings: { find: readingWarnings },
  checkSuggestion(suggestion, { isWhyRefused }) {
    if (suggestion.kind === OUTSIDE_RANGE) {
      return isNoteAt(suggestion, READINGS, "value") &&
        !isWhyRefused &&
        hasNumber(suggestion.reason)
        ? "keep"
        : "drop"
    }

    return isNoteAt(suggestion, READINGS, "instrument") ? "keep" : "drop"
  },
}

export const kinds04B = {
  [CALIBRATION_RUNS_OUT]: {
    name: "Calibration runs out soon",
    fallback: "Have it calibrated before the next measurements.",
    noteOnly: true,
  },
  [CALIBRATION_RAN_OUT]: {
    name: "Calibration has run out",
    fallback: "Calibrate it again, and repeat what was measured since.",
    noteOnly: true,
  },
  [FAR_FROM_OTHERS]: {
    name: "Far from the others",
    fallback:
      "Look at the sensor and the notes of that day. Repeat it, or flag it.",
    noteOnly: true,
  },
  [OUTSIDE_RANGE]: {
    name: "Outside what it can measure",
    fallback:
      "The instrument cannot measure this. Check the value and the unit.",
    noteOnly: true,
  },
  [OTHER_QUANTITY]: {
    name: "Not what this instrument measures",
    fallback: "This instrument measures something else.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: { ...planAndSourcesKinds, ...kinds04B },
  screens: {
    [planAiCheck.toolId]: planAiCheck,
    [sourceLogAiCheck.toolId]: sourceLogAiCheck,
    [INSTRUMENT_LOG]: instrumentsAiCheck,
    [FIELD_LOG]: readingsAiCheck,
  },
}
