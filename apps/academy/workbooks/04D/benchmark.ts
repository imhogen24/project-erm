import type { JsonObject } from "@imhogen/engine/db/schema"
import { columnSum } from "@imhogen/engine/fields/computed-columns"
import { gridNumber, itemGridOf } from "@imhogen/engine/fields/item-grid"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { FULL_WEIGHT, weightText } from "@/lib/concept-work"
import { tableOf, type GateWork } from "@/lib/gate"
import { CRITERIA_AND_WEIGHTS } from "@/lib/tool-id"

import { rowStates, totalsOf, type RegisterTable } from "../settled-tables"
import {
  alternatives,
  boundaries,
  criteria,
  FROM_LITERATURE,
  HIGH,
  MEASURED,
  wrongCriteria,
} from "./tables"

// What P4.1 and P4.2 add up to. The page counts what is typed, and the server and the
// checks what is saved, all with these.

type Payload = JsonObject | undefined

const written = z.string().catch("")

const number = z.number()

// The sum of the typed weights, to two decimals.
export const totalWeight = (payload: Payload) =>
  columnSum(payload?.[criteria.field.key], "weight")

export function weightProblem(payload: Payload): string | undefined {
  const weight = totalWeight(payload)

  return weight === FULL_WEIGHT
    ? undefined
    : `The weights total ${weightText(weight)}. They must total 100%.`
}

const countsOfCriteria = totalsOf(boundaries, criteria)

export const criteriaValues = (payload: JsonObject): JsonObject => ({
  ...countsOfCriteria(payload),
  totalWeight: weightText(totalWeight(payload)),
})

// The total is judged once every weight is typed: until then a missing one is what is
// wrong.
export function criteriaProblems(payload: JsonObject): FieldError[] {
  const field = criteria.field.key
  const rows = tableOf(payload, field)

  const isWeighed =
    rows.length > 0 &&
    rows.every(({ weight }) => number.safeParse(weight).success)

  const message = isWeighed ? weightProblem(payload) : undefined

  return [...wrongCriteria(payload), ...(message ? [{ field, message }] : [])]
}

// The IDs of a table's rows. A row with none yet is not in the grid.
const idsOf = ({ field }: RegisterTable, payload: Payload) =>
  tableOf(payload, field.key).flatMap((row) => {
    const id = written.parse(row.id).trim()

    return id === "" ? [] : [id]
  })

// How many cells of the grid are filled in, of how many, and the options that miss
// some. Only cells of rows there are count, by their IDs, and 0 is a value.
export function valuesIn(registry: Payload, records: GateWork["records"]) {
  const { cells } = itemGridOf(registry?.rawData)
  const rows = idsOf(criteria, records[CRITERIA_AND_WEIGHTS])

  const isRow = new Set(rows)

  const options = idsOf(alternatives, registry).map((id) => ({
    id,
    filled: Object.entries(cells[id] ?? {}).filter(
      ([row, cell]) => isRow.has(row) && gridNumber(cell.value) !== undefined
    ).length,
  }))

  return {
    filled: options.reduce((sum, { filled }) => sum + filled, 0),
    all: options.length * rows.length,
    missing: options.flatMap(({ id, filled }) =>
      filled < rows.length ? [id] : []
    ),
  }
}

export const valuesText = ({ filled, all }: ReturnType<typeof valuesIn>) =>
  `${filled} of ${all}`

// The finished rows with Included? on Yes.
function includedRows(registry: Payload): JsonObject[] {
  const states = rowStates(alternatives, registry)

  return tableOf(registry, alternatives.field.key).filter(
    (_, index) => states[index]!.isSettled
  )
}

// One decimal, a half rounded up.
function averageTrl(rows: readonly JsonObject[]): string {
  const sum = rows.reduce((total, { trl }) => total + Number(trl), 0)

  return rows.length === 0
    ? "-"
    : (Math.round((sum * 10) / rows.length) / 10).toFixed(1)
}

const countsOfOptions = totalsOf(alternatives)

export function registryValues(
  payload: JsonObject,
  { records }: Pick<GateWork, "records">
): JsonObject {
  const included = includedRows(payload)

  const share = (isCounted: (row: JsonObject) => boolean) =>
    `${included.filter(isCounted).length} of ${included.length}`

  return {
    ...countsOfOptions(payload),
    measuredOptions: share(
      ({ evidence }) => evidence === MEASURED || evidence === FROM_LITERATURE
    ),
    highCredibility: share(({ credibility }) => credibility === HIGH),
    averageTrl: averageTrl(included),
    valuesFilled: valuesText(valuesIn(payload, records)),
  }
}
