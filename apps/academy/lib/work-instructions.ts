import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf, type GateWork } from "@/lib/gate"
import { amountText, sumOf } from "@/lib/space-slp"
import { isRowStarted } from "@/lib/started-rows"
import { NOTHING, SOPS, sops, steps } from "@/workbooks/03G/scope-tables"
import { NO, rowStates, totalsOf, YES } from "@/workbooks/settled-tables"

// The work instructions of a line and their steps: what P7.1 works out as it is typed,
// what CHK-01 and CHK-02 read, and what later phases read. Pure functions of the saved
// answers.

type Payload = JsonObject | undefined

export type Records = GateWork["records"]

const STEPS = steps.field.key

export type Sop = {
  id: string
  name: string
  // By their IDs on P4.1 of a new line or P2.1 of an existing one. None is the whole line.
  machines: string[]
  role: string
  boundary: string
  skill: string
  rev: string
  isComplete: boolean
}

// Every SOP in its order, also one nobody has written in.
export function sopsOf(payload: Payload): Sop[] {
  const states = rowStates(sops, payload)

  return tableOf(payload, SOPS).map((row, index) => ({
    id: textOf(row.id) ?? "",
    name: textOf(row.name) ?? "",
    machines: picksOf(textOf(row.machines) ?? ""),
    role: textOf(row.role) ?? "",
    boundary: textOf(row.boundary) ?? "",
    skill: textOf(row.skill) ?? "",
    rev: textOf(row.rev) ?? "",
    isComplete: states[index]!.isFinished,
  }))
}

export type WorkStep = {
  id: string
  // The ID of its SOP, "" for none.
  sop: string
  step: string
  equipment: string
  keyPoint: string
  // Nothing for a time that is missing or not above 0.
  minutes?: number
  // On Yes, whether or not the rest is filled in.
  hasVisual: boolean
  isComplete: boolean
}

// Every step in its order. A pick of an SOP that is gone is no answer.
export function stepsOf(payload: Payload): WorkStep[] {
  const states = rowStates(steps, payload)

  return tableOf(payload, STEPS).map((row, index) => {
    const minutes = numberOf(row.minutes)

    return {
      id: textOf(row.id) ?? "",
      sop: textOf(row.sop) ?? "",
      step: textOf(row.step) ?? "",
      equipment: textOf(row.equipment) ?? "",
      keyPoint: textOf(row.keyPoint) ?? "",
      minutes: minutes !== undefined && minutes > 0 ? minutes : undefined,
      hasVisual: row.visual === YES,
      isComplete: states[index]!.isFinished,
    }
  })
}

export const totalMinutesOf = (payload: Payload): number | undefined =>
  sumOf(stepsOf(payload).map(({ minutes }) => minutes))

// The SOPs that no row names, by their IDs.
export const sopsWithout = (
  all: readonly Sop[],
  rows: readonly { sop: string }[]
): string[] => {
  const named = new Set(rows.map(({ sop }) => sop))

  return all.flatMap(({ id }) => (id === "" || named.has(id) ? [] : [id]))
}

const countsOf = totalsOf(sops, steps)

export function scopeValues(payload: JsonObject): JsonObject {
  const all = sopsOf(payload)

  return {
    [SOPS]: tableOf(payload, SOPS).map((row, index) => ({
      defined: !isRowStarted(sops.field, row)
        ? NOTHING
        : all[index]!.isComplete
          ? YES
          : NO,
    })),
    ...countsOf(payload),
    totalMinutes: amountText(totalMinutesOf(payload)),
  }
}

// A time of 0 or less is said by the field itself.
export const scopeProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, STEPS).flatMap((row, index) => {
    const wrong = steps.wrongIn?.(row, payload)

    return wrong ? [{ field: STEPS, row: index, ...wrong }] : []
  })
