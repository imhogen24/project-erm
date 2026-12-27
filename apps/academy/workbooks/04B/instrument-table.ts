import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import {
  calibrationStatuses,
  daysLeftOn,
  EXPIRED,
  nextCalDue,
  REPLACED,
  VALID,
} from "@/lib/calibration"
import { tableOf } from "@/lib/gate"

import { keptId, register, resultOf, rowStates, text } from "../settled-tables"

// The register of P2.3 as data, what is wrong between its answers, and what the app
// fills in on its rows. A row stands for one certificate: an instrument that is
// calibrated again gets a row more, which the old one names.

const dayIn = z.iso.date().optional().catch(undefined)

const numberIn = z.number().optional().catch(undefined)

// What is wrong in one row beyond its empty cells, by its column.
function wrongAnswers(row: JsonObject, reportDate: JsonValue | undefined) {
  const lastCal = dayIn.parse(row.lastCal)
  const interval = numberIn.parse(row.interval)
  const judgedOn = dayIn.parse(reportDate)

  return [
    ...(lastCal !== undefined && judgedOn !== undefined && lastCal > judgedOn
      ? [{ column: "lastCal", message: "This is after the report date." }]
      : []),
    ...(interval !== undefined &&
    // With no date yet, any day tells whether the number is one that counts.
    nextCalDue({ lastCal: lastCal ?? "2000-01-01", interval }) === undefined
      ? [
          {
            column: "interval",
            message: "Enter a whole number of days above 0.",
          },
        ]
      : []),
  ]
}

export const instruments = register({
  key: "instruments",
  label: "Measurement instrument calibration register",
  least: 4,
  limit: "min_calibrated_instruments",
  plural: "instruments",
  // Its check asks for more than an answer in each row (gate.ts).
  settledWhen: {},
  wrongIn: (row, payload) => wrongAnswers(row, payload?.reportDate)[0],
  count: { key: "validInstruments", label: "Valid" },
  columns: [
    keptId("Ins ID", "INS-", "lastInstrument"),
    text("name", "Instrument Name & Model"),
    text("certificate", "Cal Cert ID"),
    {
      key: "lastCal",
      label: "Last Cal Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    {
      key: "interval",
      label: "Interval (Days)",
      type: "number",
      required: true,
    },
    {
      key: "nextDue",
      label: "Next Cal Due",
      type: "date",
      systemFilled: true,
    },
    {
      key: "daysLeft",
      label: "Days Left",
      type: "number",
      systemFilled: true,
    },
    {
      key: "recalibratedAs",
      label: "Recalibrated As",
      type: "select",
      options: ["-"],
      optionsFromKeptRows: { describedBy: "name" },
    },
    {
      ...resultOf("status", "Calibration Status", {
        [VALID]: "good",
        [EXPIRED]: "bad",
        [REPLACED]: null,
      }),
      warnsOn: [EXPIRED],
    },
  ],
})

export const instrumentProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, "instruments").flatMap((row, index) =>
    wrongAnswers(row, payload.reportDate).map((wrong) => ({
      field: "instruments",
      row: index,
      ...wrong,
    }))
  )

// Each row's ID with its status on the report date, undefined for a row that is not
// finished and for all without that date.
export function instrumentStates(payload: JsonObject | undefined) {
  const states = rowStates(instruments, payload)

  const statuses = calibrationStatuses(
    tableOf(payload, "instruments").map((row, index) => ({
      row,
      isFinished: states[index]!.isFinished,
    })),
    payload?.reportDate
  )

  return states.map(({ id, isFinished }, index) => ({
    id,
    isFinished,
    status: statuses[index],
  }))
}

// What the app fills in on P2.3 as it is typed.
export function instrumentValues(payload: JsonObject): JsonObject {
  const states = instrumentStates(payload)

  const countOf = (status: string) =>
    String(states.filter((each) => each.status === status).length)

  return {
    instruments: tableOf(payload, "instruments").map((row, index) => ({
      ...row,
      nextDue: nextCalDue(row) ?? null,
      daysLeft: daysLeftOn(row, payload.reportDate)?.toString() ?? null,
      status: states[index]!.status ?? "-",
    })),
    validInstruments: countOf(VALID),
    expiredInstruments: countOf(EXPIRED),
  }
}
