import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { Column } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import {
  isWithin,
  parameterNumbers,
  shortNumber,
  type ParameterNumbers,
} from "@/lib/parameter-numbers"
import { DATA_REPORT, FIELD_LOG } from "@/lib/tool-id"

import {
  keptId,
  register,
  resultOf,
  rowStates,
  text,
  workedOut,
} from "../settled-tables"
import { MEASURED, readings, readingStates } from "./reading-table"

// The parameters of P2.5 as data, and what the app works out of the readings each one
// picks. Only a verified reading reaches a number here.

export const VERIFIED = "Verified"

const OUT_OF_BAND = "Out of Band"

type Records = GateWork["records"]

const written = z.string().catch("")

const numberIn = z.number().optional().catch(undefined)

const shortResult = (key: string, label: string): Column => ({
  ...workedOut(key, label),
  isShort: true,
})

export const parameters = register({
  key: "parameters",
  label: "Verified empirical parameter summary",
  least: 5,
  plural: "parameters",
  // Its check asks for the verdict of each row (gate.ts).
  settledWhen: {},
  count: { key: "verifiedParameters", label: "Parameters verified" },
  columns: [
    keptId("Param ID", "DAT-", "lastParameter"),
    text("parameter", "Engineering Parameter"),
    {
      key: "readings",
      label: "Readings",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: FIELD_LOG,
          field: readings.field.key,
          column: "id",
          describedBy: "parameter",
          onlyWhere: { column: "status", is: MEASURED },
        },
      ],
      showUnpicked: "Readings in no parameter",
      required: true,
    },
    shortResult("unit", "Unit"),
    shortResult("samples", "Samples"),
    shortResult("mean", "Mean Value"),
    shortResult("spread", "Spread (±)"),
    { key: "min", label: "Min Target", type: "number", required: true },
    { key: "max", label: "Max Target", type: "number", required: true },
    {
      ...resultOf("gate", "Verification Gate", {
        [VERIFIED]: "good",
        [OUT_OF_BAND]: "bad",
      }),
      warnsOn: [OUT_OF_BAND],
    },
  ],
})

type Reading = { id: string; value: number; unit: string }

export type ParameterState = {
  id: string
  row: JsonObject
  wrong: { column: string; message: string }[]
  isFinished: boolean
  // Its verified readings, each once.
  verified: Reading[]
  numbers: ParameterNumbers
  gate: typeof VERIFIED | typeof OUT_OF_BAND | undefined
}

// Each parameter as it stands, with the readings and instruments as `records` has them.
export function parameterStates(
  payload: JsonObject | undefined,
  records: Records
): ParameterState[] {
  // By its ID, each with its place in the log.
  const readingsById = Map.groupBy(
    readingStates(records[FIELD_LOG], records).map((state, place) => ({
      ...state,
      place,
    })),
    ({ id }) => id
  )

  const states = rowStates(parameters, payload, records)

  return tableOf(payload, parameters.field.key).map((row, index) => {
    // Each once, in the order of the log.
    const picked = [...new Set(picksOf(written.parse(row.readings)))]
      .flatMap((id) => readingsById.get(id) ?? [])
      .toSorted((one, other) => one.place - other.place)

    // A pick that is no longer Measured — Pass is wrong already, whatever its unit.
    const units = new Set(
      picked.flatMap(({ row: reading }) => {
        const unit = written.parse(reading.unit).trim()

        return reading.status === MEASURED && unit !== "" ? [unit] : []
      })
    )

    const verified = picked.flatMap(({ id, row: reading, isVerified }) => {
      const value = numberIn.parse(reading.value)

      return isVerified && value !== undefined
        ? [{ id, value, unit: written.parse(reading.unit) }]
        : []
    })

    const min = numberIn.parse(row.min)
    const max = numberIn.parse(row.max)

    const wrong = [
      ...(units.size > 1
        ? [
            {
              column: "readings",
              message: `These readings have different units: ${[...units].join(", ")}.`,
            },
          ]
        : []),
      ...(min !== undefined && max !== undefined && max < min
        ? [
            {
              column: "max",
              message: "Enter a number that is not below Min Target.",
            },
          ]
        : []),
    ]

    const { id, isFinished: isAnswered } = states[index]!
    const isFinished = isAnswered && wrong.length === 0
    const numbers = parameterNumbers(verified)

    const gate =
      isFinished &&
      numbers.mean !== undefined &&
      min !== undefined &&
      max !== undefined
        ? isWithin(numbers.mean, { min, max })
          ? VERIFIED
          : OUT_OF_BAND
        : undefined

    return { id, row, wrong, isFinished, verified, numbers, gate }
  })
}

// "4 of 5": the parameters within their targets, of all rows.
export const parametersVerified = (states: readonly ParameterState[]) =>
  `${states.filter(({ gate }) => gate === VERIFIED).length} of ${states.length}`

// A reading two parameters pick counts once.
export const totalSamples = (states: readonly ParameterState[]) =>
  new Set(states.flatMap(({ verified }) => verified.map(({ id }) => id))).size

export const parameterProblems = (
  payload: JsonObject,
  { records }: GateWork
): FieldError[] =>
  parameterStates(payload, records).flatMap(({ wrong }, row) =>
    wrong.map((each) => ({ field: parameters.field.key, row, ...each }))
  )

// What the app fills in on the parameters as they are typed.
export function parameterValues(
  payload: JsonObject,
  { records }: GateWork
): JsonObject {
  const states = parameterStates(payload, records)

  return {
    parameters: states.map(({ row, numbers, gate }) => ({
      ...row,
      unit: numbers.unit ?? "-",
      samples: String(numbers.samples),
      mean: shortNumber(numbers.mean),
      spread: shortNumber(numbers.spread),
      gate: gate ?? "-",
    })),
    verifiedParameters: parametersVerified(states),
    totalSamples: String(totalSamples(states)),
  }
}

export type VerifiedParameter = {
  id: string
  name: string
  unit: string
  samples: number
  mean: number
  // Undefined with one reading.
  spread: number | undefined
  min: number
  max: number
}

// The figures a later phase may use, from the saved answers of this phase by their
// screen's ID. An estimate, a flagged reading, a refused one and a parameter that is not
// Verified are never in it.
export const measuredParameters = (records: Records): VerifiedParameter[] =>
  parameterStates(records[DATA_REPORT], records).flatMap(
    ({ id, row, numbers, gate }) => {
      const { unit, samples, mean, spread } = numbers
      const min = numberIn.parse(row.min)
      const max = numberIn.parse(row.max)

      return gate === VERIFIED &&
        unit !== undefined &&
        mean !== undefined &&
        min !== undefined &&
        max !== undefined
        ? [
            {
              id,
              name: written.parse(row.parameter).trim(),
              unit,
              samples,
              mean,
              spread,
              min,
              max,
            },
          ]
        : []
    }
  )
