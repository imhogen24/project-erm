import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"
import { isRowStarted } from "@/lib/started-rows"
import {
  BPCS,
  INTERLOCKS,
  interlocks,
  limitProblemsIn,
  VARIABLES,
  variables,
} from "@/workbooks/03E/tables"
import { NO, rowStates, totalsOf, YES } from "@/workbooks/settled-tables"

export { INTERLOCKS, VARIABLES }

// The critical variables of a new line with their limits, and its interlocks: what P5.1
// works out as it is typed, what its checks read, and what later phases read. Everything
// here reads saved answers only.

type Payload = JsonObject | undefined

const idOf = (row: JsonObject) => textOf(row.id) ?? ""

// Whether a safety system of its own takes part, not the ordinary controls alone.
export function hasSis(row: JsonObject): boolean {
  const layer = textOf(row.layer)

  return layer !== undefined && layer !== BPCS
}

export type ControlVariable = {
  id: string
  // The machines it is measured on, by their IDs on P4.1.
  machines: string[]
  variable: string
  unit: string
  target: number | undefined
  lowTrip: number | undefined
  lowAlarm: number | undefined
  highAlarm: number | undefined
  highTrip: number | undefined
  action: string
  layer: string
  hasSis: boolean
  // Every cell is answered, with an alarm, a trip and limits that rise.
  isDefined: boolean
}

// Every row of the first table, in its order, also one nobody has written in.
export function controlVariablesOf(payload: Payload): ControlVariable[] {
  const states = rowStates(variables, payload)

  return tableOf(payload, VARIABLES).map((row, index) => ({
    id: idOf(row),
    machines: picksOf(textOf(row.machines) ?? ""),
    variable: textOf(row.variable) ?? "",
    unit: textOf(row.unit) ?? "",
    target: numberOf(row.target),
    lowTrip: numberOf(row.lowTrip),
    lowAlarm: numberOf(row.lowAlarm),
    highAlarm: numberOf(row.highAlarm),
    highTrip: numberOf(row.highTrip),
    action: textOf(row.action) ?? "",
    layer: textOf(row.layer) ?? "",
    hasSis: hasSis(row),
    isDefined: states[index]!.isFinished,
  }))
}

export type Interlock = {
  id: string
  name: string
  condition: string
  action: string
  failSafe: string
  layer: string
  // Student roles, such as CA.
  owners: string[]
  hasSis: boolean
  isComplete: boolean
  // Complete, and on Yes.
  isVerified: boolean
}

// Every row of the second table, in its order, also one nobody has written in.
export function interlocksOf(payload: Payload): Interlock[] {
  const states = rowStates(interlocks, payload)

  return tableOf(payload, INTERLOCKS).map((row, index) => ({
    id: idOf(row),
    name: textOf(row.name) ?? "",
    condition: textOf(row.condition) ?? "",
    action: textOf(row.action) ?? "",
    failSafe: textOf(row.failSafe) ?? "",
    layer: textOf(row.layer) ?? "",
    owners: picksOf(textOf(row.owner) ?? ""),
    hasSis: hasSis(row),
    isComplete: states[index]!.isFinished,
    isVerified: states[index]!.isSettled,
  }))
}

export const controlLimitsProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, VARIABLES).flatMap((row, index) =>
    limitProblemsIn(row).map((problem) => ({
      field: VARIABLES,
      row: index,
      ...problem,
    }))
  )

export function controlLimitsValues(payload: JsonObject): JsonObject {
  const rows = tableOf(payload, VARIABLES)
  const all = controlVariablesOf(payload)

  const withSis = (each: readonly { hasSis: boolean }[]) =>
    String(each.filter((row) => row.hasSis).length)

  return {
    [VARIABLES]: all.map(({ isDefined }, index) => ({
      defined: !isRowStarted(variables.field, rows[index]!, index)
        ? "-"
        : isDefined
          ? YES
          : NO,
    })),
    ...totalsOf(variables, interlocks)(payload),
    variablesWithSis: withSis(all),
    interlocksWithSis: withSis(interlocksOf(payload)),
  }
}
