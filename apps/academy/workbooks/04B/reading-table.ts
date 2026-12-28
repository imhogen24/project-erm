import type { JsonObject } from "@imhogen/engine/db/schema"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { calibrationOn, nextCalDue } from "@/lib/calibration"
import { tableOf, type GateWork } from "@/lib/gate"
import { INSTRUMENT_LOG } from "@/lib/tool-id"

import { keptId, list, register, rowStates, text } from "../settled-tables"
import { instruments, instrumentStates } from "./instrument-table"

// The log of P2.4 as data, what is wrong with a reading, and whether it is verified. The
// page, the checks and P2.5 read it with the functions here. A reading is judged by the
// certificate of its instrument on its own day, never on the day of the report.

export const MEASURED = "Measured — Pass"

const FLAGGED = "Flagged — Outlier"

const ESTIMATE = "Estimate Only"

type Records = GateWork["records"]

const written = z.string().catch("")

const dayIn = z.iso.date().optional().catch(undefined)

export const readings = register({
  key: "readings",
  label: "Timestamped field & lab readings",
  least: 6,
  limit: "min_field_readings",
  plural: "readings",
  settledWhen: { status: MEASURED },
  count: { key: "verifiedReadings", label: "Verified readings" },
  columns: [
    keptId("Read ID", "MEA-", "lastReading"),
    {
      key: "date",
      label: "Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    { key: "time", label: "Time", type: "time" },
    { key: "ambient", label: "Ambient (°C)", type: "number", required: true },
    {
      key: "instrument",
      label: "Instrument",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: INSTRUMENT_LOG,
          field: instruments.field.key,
          column: "id",
          describedBy: "name",
        },
      ],
      storesId: true,
      required: true,
    },
    text("parameter", "Measured Parameter"),
    { key: "value", label: "Raw Value", type: "number", required: true },
    text("unit", "Unit"),
    list(
      "status",
      "QA / Evidence Status",
      [MEASURED, FLAGGED, ESTIMATE],
      undefined,
      { [MEASURED]: "good", [FLAGGED]: "bad" }
    ),
    {
      key: "settled",
      label: "How the Flag Was Settled",
      type: "longText",
      usedWhen: { column: "status", is: [FLAGGED] },
    },
  ],
})

type Wrong = { column: string; message: string; isCalibration?: true }

type Certificate = { row: JsonObject; isFinished: boolean }

// What is wrong in one reading beyond its empty cells, by its column.
function wrongAnswers(
  row: JsonObject,
  certificates: ReadonlyMap<string, Certificate>,
  reportDate: string | undefined
): Wrong[] {
  const date = dayIn.parse(row.date)
  const id = written.parse(row.instrument)
  const certificate = certificates.get(id)

  const late: Wrong[] =
    date !== undefined && reportDate !== undefined && date > reportDate
      ? [
          {
            column: "date",
            message: `This is after the report date, ${shownDay(reportDate)}.`,
          },
        ]
      : []

  // One that was removed is no longer in the list, which says so itself.
  if (!certificate) {
    return late
  }

  if (!certificate.isFinished) {
    return [
      ...late,
      { column: "instrument", message: `Complete ${id} on P2.3 first.` },
    ]
  }

  const held = calibrationOn(certificate.row, date)
  const lastCal = shownDay(written.parse(certificate.row.lastCal))
  const due = shownDay(nextCalDue(certificate.row) ?? "")

  if (held !== "notYet" && held !== "ranOut") {
    return late
  }

  return [
    ...late,
    {
      column: "instrument",
      message:
        held === "ranOut"
          ? `The calibration of ${id} ran out on ${due}.`
          : `${id} was calibrated on ${lastCal}, after this reading.`,
      isCalibration: true,
    },
  ]
}

export type ReadingState = {
  id: string
  row: JsonObject
  wrong: Wrong[]
  isFinished: boolean
  isRefused: boolean
  isOutOfCalibration: boolean
  isFlagOpen: boolean
  isVerified: boolean
}

// Each reading as it stands, with the instruments as P2.3 has them in `records`.
export function readingStates(
  payload: JsonObject | undefined,
  records: Records
): ReadingState[] {
  const register = records[INSTRUMENT_LOG]
  const rows = tableOf(register, instruments.field.key)

  const certificates = new Map(
    instrumentStates(register).map(({ id, isFinished }, index) => [
      id,
      { row: rows[index]!, isFinished },
    ])
  )

  const reportDate = dayIn.parse(register?.reportDate)
  const states = rowStates(readings, payload, records)

  return tableOf(payload, readings.field.key).map((row, index) => {
    const { id, isFinished, isSettled } = states[index]!
    const wrong = wrongAnswers(row, certificates, reportDate)

    return {
      id,
      row,
      wrong,
      isFinished,
      isRefused: wrong.length > 0,
      isOutOfCalibration: wrong.some(({ isCalibration }) => isCalibration),
      isFlagOpen:
        row.status === FLAGGED && written.parse(row.settled).trim() === "",
      isVerified: isSettled && wrong.length === 0,
    }
  })
}

// An open flag counts whatever else its row misses, so none is overlooked.
export const readingCounts = (states: readonly ReadingState[]) => ({
  verified: states.filter(({ isVerified }) => isVerified).length,
  openFlags: states.filter(({ isFlagOpen }) => isFlagOpen).length,
  estimates: states.filter(
    ({ row, isFinished, isRefused }) =>
      row.status === ESTIMATE && isFinished && !isRefused
  ).length,
})

export const readingProblems = (
  payload: JsonObject,
  { records }: GateWork
): FieldError[] =>
  readingStates(payload, records).flatMap(({ wrong }, row) =>
    wrong.map(({ column, message }) => ({
      field: readings.field.key,
      row,
      column,
      message,
    }))
  )

// What the app fills in under the log as it is typed.
export function readingValues(
  payload: JsonObject,
  { records }: GateWork
): JsonObject {
  const { verified, openFlags, estimates } = readingCounts(
    readingStates(payload, records)
  )

  return {
    verifiedReadings: String(verified),
    openFlags: String(openFlags),
    estimates: String(estimates),
  }
}
