import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { calibrationOn } from "@/lib/calibration"
import { tableOf } from "@/lib/gate"
import { textIn } from "@/lib/proto-kit"
import { INSTRUMENT_LOG } from "@/lib/tool-id"

// Picks of the instruments of P2.3 of a field investigation, and whether each was
// calibrated on a day, for every later workbook that has such a column.

// The table of P2.3 with every instrument and its certificate.
const INSTRUMENTS = "instruments"

// The hidden copy of the instruments of P2.3 that a screen with such picks keeps: today's
// while the phase is open, and from the submission on those it was judged by.
export const REGISTER = "register"

export const registerCopy = {
  key: REGISTER,
  label: "Instruments",
  type: "table" as const,
  inherited: { tool: INSTRUMENT_LOG, field: INSTRUMENTS },
  systemFilled: true as const,
  hidden: true as const,
  columns: [
    { key: "id", label: "Ins ID", type: "text" as const },
    { key: "name", label: "Instrument Name & Model", type: "text" as const },
  ],
}

// One or more instruments of P2.3.
export const instrumentPick = {
  key: "instruments",
  label: "Instruments",
  type: "select" as const,
  multiple: true as const,
  options: [],
  optionsFrom: [
    {
      tool: INSTRUMENT_LOG,
      field: INSTRUMENTS,
      column: "id",
      describedBy: "name",
    },
  ],
}

type Payload = JsonObject | undefined

// The register of instruments a screen holds, by their IDs.
export type Register = ReadonlyMap<string, JsonObject>

// Somebody who only reads gets no answers before the first save, and then the instruments
// are only in what the screen copies from the second phase: `copied` is that.
export const instrumentsIn = (payload: Payload, copied?: Payload): Register =>
  new Map(
    tableOf(payload?.[REGISTER] === undefined ? copied : payload, REGISTER).map(
      (row) => [textIn(row, "id"), row]
    )
  )

const picksIn = (row: JsonObject) => picksOf(textIn(row, instrumentPick.key))

const day = z.iso.date()

// The picked instruments whose calibration did not hold on a day. One that is no longer in
// the register is not here: the list says that itself.
export const uncalibratedOn = (
  row: JsonObject,
  on: string,
  register: Register
): string[] =>
  picksIn(row).filter((id) => {
    const instrument = register.get(id)

    return (
      instrument !== undefined &&
      day.safeParse(row[on]).success &&
      calibrationOn(instrument, row[on]) !== "held"
    )
  })

// Whether every picked instrument is in the register and was calibrated on a day.
export const allCalibratedOn = (
  row: JsonObject,
  on: string,
  register: Register
): boolean =>
  picksIn(row).every((id) => {
    const instrument = register.get(id)

    return (
      instrument !== undefined && calibrationOn(instrument, row[on]) === "held"
    )
  })

// "INS-03 was not calibrated on this day."
export const notCalibrated = (ids: readonly string[]) =>
  `${ids.join(", ")} ${ids.length === 1 ? "was" : "were"} not calibrated on this day.`
