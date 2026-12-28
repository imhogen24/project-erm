import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"
import {
  basisRows,
  designBasisTable,
  LOCKED,
  otherParametersTable,
  YES,
  type BasisId,
} from "@/workbooks/03C/tables"
import { CUSTOM, unitOperationsTable } from "@/workbooks/unit-operations"

export { CUSTOM }

// What P3.1 of a new line says and adds up to: on the screen as it is typed, in the
// checks CHK-01 and CHK-02 on what is saved, and for the balances of the later screens.

type Payload = JsonObject | undefined

const text = z.string().catch("")

const aboveZero = {
  allowed: z.number().gt(0),
  message: "Enter a number above 0.",
}

const percentage = {
  allowed: z.number().min(0).lt(100),
  message: "Enter 0 or more, and less than 100.",
}

const hoursADay = {
  allowed: z.number().gt(0).max(24),
  message: "Enter a number above 0, up to 24.",
}

type Rule = { allowed: z.ZodType<number>; message: string }

// The temperature may be any number.
const basisRules: Partial<Record<BasisId, Rule>> = {
  "PDB-01": aboveZero,
  "PDB-02": percentage,
  "PDB-03": percentage,
  "PDB-05": hoursADay,
  "PDB-06": percentage,
}

const anyNumber = z.number()

// An empty cell is for the rule that it must be filled in.
const isRefused = (rule: Rule | undefined, value: JsonValue | undefined) =>
  rule !== undefined &&
  anyNumber.safeParse(value).success &&
  !rule.allowed.safeParse(value).success

// Its six rows are there before anything is saved.
const basisOf = (payload: Payload): JsonObject[] => {
  const saved = tableOf(payload, designBasisTable.key)

  return basisRows.map((fixed, index) => ({ ...saved[index], ...fixed }))
}

const unitsOf = (payload: Payload) => tableOf(payload, unitOperationsTable.key)

// A number of the six fixed rows, nothing while it is missing or out of its range.
export function basisValue(payload: Payload, id: BasisId): number | undefined {
  const value = basisOf(payload).find((row) => row.id === id)?.value
  const rule: Rule | undefined = basisRules[id]

  return (rule?.allowed ?? anyNumber).safeParse(value).data
}

// Everything in the feed that is not water, in its own unit. The moisture is water as
// a percentage of the total weight.
export const drySolids = (feed: number, moisture: number) =>
  rounded((feed * (100 - moisture)) / 100)

export function drySolidsIn(payload: Payload): number | undefined {
  const feed = basisValue(payload, "PDB-01")
  const moisture = basisValue(payload, "PDB-02")

  return feed === undefined || moisture === undefined
    ? undefined
    : drySolids(feed, moisture)
}

const upToThree = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 })

// "320 kg/hr", or "-" without one.
export function drySolidsText(payload: Payload): string {
  const solids = drySolidsIn(payload)

  return solids === undefined ? "-" : `${upToThree.format(solids)} kg/hr`
}

// What is wrong beyond the cells' own rules: a number out of its range.
export const designBasisProblems = (payload: JsonObject): FieldError[] => [
  ...basisRows.flatMap(({ id }, row) => {
    const rule = basisRules[id]

    return rule && isRefused(rule, basisOf(payload)[row]?.value)
      ? [
          {
            field: designBasisTable.key,
            row,
            column: "value",
            message: rule.message,
          },
        ]
      : []
  }),
  ...unitsOf(payload).flatMap(({ pressure }, row) =>
    isRefused(aboveZero, pressure)
      ? [
          {
            field: unitOperationsTable.key,
            row,
            column: "pressure",
            message: aboveZero.message,
          },
        ]
      : []
  ),
]

// A row with the two things asked of it: every required cell holds a valid answer, and
// it says Locked or Yes.
export type CheckedRow = {
  id: string
  isComplete: boolean
  isSettled: boolean
  row: JsonObject
}

function rowsOf(
  table: TableField,
  rows: JsonObject[],
  says: { column: string; answer: string }
): CheckedRow[] {
  const held = { [table.key]: rows }
  const finished = finishedRows(table, held)

  const wrong = new Set(
    designBasisProblems(held).flatMap(({ field, row }) =>
      field === table.key ? [row] : []
    )
  )

  return rows.map((row, index) => ({
    id: text.parse(row.id),
    isComplete: finished[index] === true && !wrong.has(index),
    isSettled: row[says.column] === says.answer,
    row,
  }))
}

// The six fixed rows, then those the team added.
export const parametersOf = (payload: Payload): CheckedRow[] => {
  const locked = { column: "lock", answer: LOCKED }

  return [
    ...rowsOf(designBasisTable, basisOf(payload), locked),
    ...rowsOf(
      otherParametersTable,
      tableOf(payload, otherParametersTable.key),
      locked
    ),
  ]
}

export const unitOperationsOf = (payload: Payload): CheckedRow[] =>
  rowsOf(unitOperationsTable, unitsOf(payload), {
    column: "tagged",
    answer: YES,
  })

// "4 of 5": the complete rows that say so, of all rows.
export const settledText = (rows: readonly CheckedRow[]) =>
  `${rows.filter(({ isComplete, isSettled }) => isComplete && isSettled).length} of ${rows.length}`

// How many units are complete, and how many of those are made for this line.
export function unitCounts(units: readonly CheckedRow[]) {
  const complete = units.filter(({ isComplete }) => isComplete)

  return {
    units: complete.length,
    custom: complete.filter(({ row }) => row.sourcing === CUSTOM).length,
  }
}

export function designBasisTotals(payload: JsonObject): JsonObject {
  const units = unitOperationsOf(payload)
  const counts = unitCounts(units)

  return {
    parametersLocked: settledText(parametersOf(payload)),
    drySolidsIn: drySolidsText(payload),
    unitCount: String(counts.units),
    customCount: String(counts.custom),
    taggedCount: settledText(units),
  }
}
